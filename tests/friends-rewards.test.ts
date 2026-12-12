import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {database,identity,login,command,state,type Command} from '../server/room.ts';

test('好友房预留、重进、解散/过期与四人开局；沙箱礼包与设置',async()=>{
  const db=await database();
  try{
    const ids=[];for(let i=0;i<4;i++)ids.push(identity(await login(db,'threshold')));
    const [host,guest]=ids;
    const act=(id:string,cmd:Command,key=randomUUID())=>command(db,id,key,cmd);
    await act(host,{kind:'audio',music:false,sound:true});
    assert.equal((await state(db,host)).music,false);
    await act(host,{kind:'gift'});
    await assert.rejects(act(host,{kind:'gift'}),/已领取/);
    assert.equal((await state(db,host)).coins,61);
    await act(host,{kind:'signin'});await assert.rejects(act(host,{kind:'signin'}),/已签到/);
    await db.query('UPDATE accounts SET points=150 WHERE id=$1',[host]);
    const create=()=>act(host,{kind:'host',variant:'推倒胡'});
    let v=await create();let code=v.invite!.code;
    assert.equal(v.points,30);
    await act(guest,{kind:'join',code});await act(guest,{kind:'join',code});
    assert.equal((await state(db,guest)).invite!.count,2);
    await act(host,{kind:'dismiss'});assert.equal((await state(db,host)).points,150);
    assert.equal((await state(db,guest)).invite,null);
    await create();await db.exec("UPDATE invitations SET expires=now()-interval '1 second'");
    assert.equal((await state(db,host)).points,150);assert.equal((await state(db,host)).points,150);
    v=await create();code=v.invite!.code;
    for(const id of ids.slice(1))await act(id,{kind:'join',code});
    for(const id of ids){
      const result=await state(db,id);assert.ok(result.table);
      assert.equal((result.table as any).social,true);assert.equal(result.invite,null);
      assert.equal(result.table.seats[result.table.seat].name,result.profile.name);
      assert.deepEqual(result.table.seats.map(s=>s.name),(await state(db,host)).table!.seats.map(s=>s.name));
    }
    const before=await state(db,guest),room=before.table!.id;
    assert.equal(before.table!.entryMode,'friend');
    const left=await act(guest,{kind:'leave',room});
    assert.equal(left.table,null);assert.equal(left.points,before.points-1);assert.ok(left.cooldownUntil);
    const remaining=(await state(db,host)).table!;
    assert.equal(remaining.seats[before.table!.seat].left,true);
    assert.equal((await state(db,host)).coins,62);
  }finally{await db.close();}
});
