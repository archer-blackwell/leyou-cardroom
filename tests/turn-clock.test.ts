import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {command,database,identity,login,state,tickTurns} from '../server/room.ts';
import {deal,timeoutMove} from '../server/game.ts';
import {regionalDeal,regionalMove,regionTimeout} from '../server/regional.ts';

test('权威 15 秒回合可离线推进，并发触发只生效一次；隔次手动出牌重置连续超时',async t=>{
  const db=await database();t.after(()=>db.close());
  const ids=await Promise.all([0,1,2].map(async()=>identity(await login(db))));
  for(const id of ids)await command(db,id,randomUUID(),{kind:'match'});
  const {id:room,seats}=(await db.query<{id:string;seats:string[]}>('SELECT id,seats FROM rooms')).rows[0];
  const game=deal();
  Object.assign(game,{phase:'play',landlord:0,leader:0,bid:1,turn:0,hands:[[16,8,0,20,12,4],[13,9,5],[14,10,6]]});
  await db.query('UPDATE rooms SET game=$1 WHERE id=$2',[JSON.stringify(game),room]);
  const snapshot=async()=>{const v=await state(db,seats[0]);return v.table!;};
  const first=await snapshot();
  assert.ok(first.turnDeadline!>Date.now()+13000&&first.turnDeadline!<=Date.now()+15000);
  const expire=()=>db.query("UPDATE rooms SET deadline=now()-interval '1 second' WHERE id=$1",[room]);
  const manual=async (seat:number,action:any)=>{
    const v=await snapshot();
    return command(db,seats[seat],randomUUID(),{kind:'move',version:v.version,room,action});
  };
  const passBack=async()=>{await manual(1,{kind:'pass'});await manual(2,{kind:'pass'});};
  await expire();
  await assert.rejects(command(db,seats[0],randomUUID(),{kind:'move',version:first.version,room,action:{kind:'play',cards:[20]}}),/回合/);
  await Promise.all([tickTurns(db),tickTurns(db),state(db,seats[2])]);
  const next=await snapshot();assert.deepEqual(next.last,[0]);assert.equal(next.version,first.version+1);assert.equal(next.lastSeat,0);
  await expire();await tickTurns(db);
  const followed=await snapshot();assert.deepEqual(followed.counts,[5,2,3]);assert.deepEqual(followed.last,[5]);assert.equal(followed.turn,2);
  await manual(2,{kind:'pass'});await manual(0,{kind:'play',cards:[8]});await passBack();
  await expire();await tickTurns(db);assert.equal((await state(db,seats[0])).trusted,false);
  await passBack();await expire();await tickTurns(db);
  const trusted=await state(db,seats[0]);assert.equal(trusted.trusted,true);
  assert.equal(trusted.table!.seats[0].trusted,true);assert.deepEqual(trusted.table!.last,[12]);
  await command(db,seats[0],randomUUID(),{kind:'trustee',room,enabled:false});
  assert.equal((await state(db,seats[0])).trusted,false);
});

test('机器人回合先可见，短暂思考后自动推进，早到轮询不会抢走展示时间',async t=>{
  const db=await database();t.after(()=>db.close());
  const id=identity(await login(db));const start=await command(db,id,randomUUID(),{kind:'practice'});
  const room=start.table!.id,g=deal();g.turn=1;
  await db.query("UPDATE rooms SET game=$1,deadline=now()+interval '15 seconds' WHERE id=$2",[JSON.stringify(g),room]);
  await tickTurns(db);assert.equal((await state(db,id)).table!.turn,1);
  await db.query("UPDATE rooms SET deadline=now()+interval '13 seconds' WHERE id=$1",[room]);
  await Promise.all([tickTurns(db),tickTurns(db)]);
  const next=(await state(db,id)).table!;assert.equal(next.version,1);assert.equal(next.turn,2);
});

test('超时尊重各玩法的特殊阶段、最小合法首出和必须跟牌',()=>{
  const landlord=deal();assert.deepEqual(timeoutMove(landlord),{kind:'bid',value:0});
  for(const variant of ['跑得快','够级','保皇','血战到底','推倒胡']){
    const g=regionalDeal(variant);
    for(let i=0;i<120&&g.phase==='play';i++){
      const action=regionTimeout(g);
      regionalMove(g,g.turn,action);
    }
  }
  const fast=regionalDeal('跑得快');
  Object.assign(fast,{turn:0,first:false,hands:[[40,4],[8],[16]],pattern:{kind:'single',high:0,length:1},lastCards:[0],leader:2});
  assert.deepEqual(regionTimeout(fast),{kind:'play',cards:[4]});
});
