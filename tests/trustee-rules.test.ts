import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {command,database,identity,login,state,tickTurns} from '../server/room.ts';
import {deal,type Game} from '../server/game.ts';
import {trustDeadline,trustPayout} from '../server/trustee.ts';

async function matched(){
  const db=await database();
  const ids=await Promise.all([0,1,2].map(async()=>identity(await login(db))));
  for(const id of ids)await command(db,id,randomUUID(),{kind:'match'});
  const {id,seats}=(await db.query<{id:string;seats:string[]}>('SELECT id,seats FROM rooms')).rows[0];
  const store=(game:Game)=>db.query('UPDATE rooms SET game=$1 WHERE id=$2',[JSON.stringify(game),id]);
  const advanceClock=(ms:number)=>db.query("UPDATE rooms SET deadline=now()+interval '15 seconds'-($2::int*interval '1 millisecond') WHERE id=$1",[id,ms]);
  const trust=(seat:number,enabled:boolean)=>command(db,seats[seat],randomUUID(),{kind:'trustee',room:id,enabled});
  return {db,id,seats,store,advanceClock,trust};
}

test('无解自动不出全桌可见，不计超时，有王炸的下家仍然可以选择',async t=>{
  const {db,id,seats,store,advanceClock}=await matched();t.after(()=>db.close());
  const g=deal();Object.assign(g,{phase:'play',landlord:0,turn:0,leader:0,bid:1,hands:[[40,44],[0,4],[52,53,8]]});
  await store(g);
  await command(db,seats[0],randomUUID(),{kind:'move',room:id,version:g.version,action:{kind:'play',cards:[40]}});
  assert.equal((await state(db,seats[1])).table!.forcedPass,true);
  await advanceClock(500);
  await Promise.all([tickTurns(db),tickTurns(db)]);
  const peers=await Promise.all(seats.map(p=>state(db,p)));
  for(const peer of peers){
    const table=peer.table!;assert.equal(table.turn,2);assert.equal(table.version,g.version+2);
    const event=table.events.at(-1)!;assert.deepEqual([event.seat,event.kind,event.source],[1,'pass','automatic']);
    assert.equal(peer.trusted,false);
  }
  await advanceClock(700);await tickTurns(db);assert.equal((await state(db,seats[2])).table!.forcedPass,false);
  const after=(await db.query<{missed:object}>('SELECT missed FROM rooms WHERE id=$1',[id])).rows[0];
  assert.deepEqual(after.missed,{});
});

test('重复托管保留期限、取消立即恢复，跨过期限只削减胜方实得并记录销毁',async t=>{
  const {db,id,seats,store,advanceClock,trust}=await matched();t.after(()=>db.close());
  const g=deal();Object.assign(g,{phase:'play',landlord:0,turn:0,leader:0,bid:2,hands:[[40],[0,4],[8]]});
  await store(g);
  const first=(await trust(0,true)).table!.trustDeadline!;assert.ok(first>=Date.now()+14_000);
  assert.equal((await trust(0,true)).table!.trustDeadline,first);
  assert.equal((await trust(0,false)).table!.trustDeadline,null);
  await trust(0,true);await trust(1,true);
  const old=Date.now()-16_000;
  await db.query("UPDATE rooms SET game=jsonb_set(game,'{trustSince}',$2) WHERE id=$1",[id,JSON.stringify({0:old,1:old})]);
  await advanceClock(1800);await Promise.all([tickTurns(db),tickTurns(db)]);
  const result=(await state(db,seats[1])).table!.result;
  assert.deepEqual(result.received,[2,0,0]);assert.deepEqual(result.paid,[0,2,2]);
  assert.deepEqual(result.trustWithheld,[2,0,0]);assert.equal(result.burned,2);
  const sink=await db.query<{coins:number}>("SELECT coins FROM ledger WHERE ref=$1 AND kind='burn'",[id]);
  assert.deepEqual(sink.rows,[{coins:2}]);
});

test('掉线托管从宽限期结束起算，恢复连接清除掉线期限，收益按已配置比例取整',()=>{
  const seen=new Date(5000);
  assert.equal(trustDeadline(undefined,seen,{trustSeconds:9},34_999),null);
  assert.equal(trustDeadline(undefined,seen,{trustSeconds:9},35_000),44_000);
  assert.equal(trustDeadline(undefined,new Date(36_000),{trustSeconds:9},36_000),null);
  assert.equal(trustDeadline(34_000,seen,{trustSeconds:9},40_000),43_000);
  assert.deepEqual([-3,0,1,8].map(n=>trustPayout(n,75)),[-3,0,0,6]);
});
