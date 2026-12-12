import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {command,database,identity,login,state,tickTurns,watchState} from '../server/room.ts';
import {deal} from '../server/game.ts';
import {playerHistory,placement} from '../server/player-history.ts';
import {regionalDeal} from '../server/regional.ts';

test('首出前退出保留座位，冷却跨玩法；退出重试、AI出牌和最终结算各执行一次',async t=>{
  const db=await database();t.after(()=>db.close());
  const ids=await Promise.all([1,2,3].map(async()=>identity(await login(db))));
  for(const id of ids)await command(db,id,randomUUID(),{kind:'match'});
  const {id:room,seats}=(await db.query<{id:string;seats:string[]}>('SELECT id,seats FROM rooms')).rows[0];
  const g=Object.assign(deal(),{phase:'play',landlord:0,turn:0,leader:0,bid:1,hands:[[0],[4],[8]]});
  await db.query('UPDATE rooms SET game=$1 WHERE id=$2',[JSON.stringify(g),room]);
  const [me,peer]=seats,first=await state(db,me);
  assert.equal(first.table!.entryMode,'match');assert.equal(first.table!.exitPointCost,1);
  const notify=watchState(db,peer,new URLSearchParams({room,version:'0',presence:'000'}));
  const key=randomUUID(),leave=()=>command(db,me,key,{kind:'leave',room});
  const [left,retry]=await Promise.all([leave(),leave()]);
  assert.equal(left.history[0].status,'left');assert.equal(left.history[0].outcome,'pending');assert.equal(left.history[0].endedAt,null);
  assert.deepEqual(left,retry);assert.equal(left.table,null);assert.equal(left.points,first.points-1);
  assert.ok(left.cooldownUntil!>Date.now()+290000&&left.cooldownUntil!<=Date.now()+300000);
  const spectator=(await notify).table!;
  assert.equal(spectator.seats[0].left,true);assert.equal(spectator.seats[0].trusted,true);
  assert.equal(spectator.seats[0].name,first.profile.name);assert.equal(spectator.version,0);
  await assert.rejects(command(db,me,randomUUID(),{kind:'move',room,version:0,action:{kind:'play',cards:[0]}}),/牌桌/);
  for(const cmd of [{kind:'match'},{kind:'regional',variant:'推倒胡'},{kind:'join',code:'123456'}] as const)
    await assert.rejects(command(db,me,randomUUID(),cmd),/冷却/);
  assert.equal(left.committedCoins,first.coins);
  await assert.rejects(command(db,me,randomUUID(),{kind:'exchange',coins:1}),/待上局结算/);
  const practice=await command(db,me,randomUUID(),{kind:'practice'});
  assert.equal(practice.table!.entryMode,'practice');assert.equal(practice.table!.exitPointCost,0);
  await command(db,peer,randomUUID(),{kind:'away',room});
  await db.query("UPDATE rooms SET deadline=now() WHERE id=$1",[room]);
  await Promise.all([tickTurns(db),tickTurns(db)]);
  const finished=(await state(db,peer)).table!;
  const history=await db.transaction(tx=>playerHistory(tx,me,0)),record=history.rows.find(h=>h.id===room)!;
  assert.equal(record.status,'left');assert.equal(record.outcome,'win');assert.equal(record.netCoins,2);assert.equal(record.rank,1);assert.ok(record.endedAt);
  assert.equal((await state(db,peer)).history[0].status,'offline');
  assert.equal(finished.phase,'done');assert.equal(finished.version,1);
  assert.deepEqual(finished.events.map(e=>[e.seat,e.source,e.cards]),[[0,'automatic',[0]]]);
  assert.deepEqual((await db.query("SELECT actor FROM ledger WHERE ref=$1 AND kind='settle' ORDER BY actor",[room])).rows.map(v=>v.actor),[...seats].sort());
  assert.equal((await db.query("SELECT count(*)::int n FROM ledger WHERE actor=$1 AND kind='first-win'",[me])).rows[0].n,0);
  assert.equal((await state(db,me)).table!.id,practice.table!.id);
  const free=await command(db,me,randomUUID(),{kind:'leave',room:practice.table!.id});
  assert.equal(free.cooldownUntil,left.cooldownUntil);assert.equal(free.points,left.points);
});

test('仅一名真人的公开补位局有退出冷却，零积分可退，冷却到期后可匹配',async t=>{
  const db=await database();t.after(()=>db.close());
  const id=identity(await login(db));
  await db.query('UPDATE accounts SET points=0 WHERE id=$1',[id]);
  await command(db,id,randomUUID(),{kind:'match'});
  await db.query("UPDATE accounts SET queued_at=now()-interval '5 seconds' WHERE id=$1",[id]);
  const active=(await state(db,id)).table!;
  assert.equal(active.practice,true);assert.equal(active.entryMode,'match');
  const left=await command(db,id,randomUUID(),{kind:'leave',room:active.id});
  assert.equal(left.points,0);assert.ok(left.cooldownUntil);
  await db.query("UPDATE accounts SET cooldown=now()-interval '1 second' WHERE id=$1",[id]);
  assert.equal((await command(db,id,randomUUID(),{kind:'match'})).waiting,true);
});

test('正式区域场退票不重扣；掉线宽限内重连可立即手动首出',async t=>{
  const db=await database();t.after(()=>db.close());
  const ids=await Promise.all([0,1,2].map(async()=>identity(await login(db))));
  for(const id of ids){
    await command(db,id,randomUUID(),{kind:'shortticket'});
    await command(db,id,randomUUID(),{kind:'regional',variant:'跑得快',useTicket:true});
  }
  const {id:room,seats}=(await db.query<{id:string;seats:string[]}>('SELECT id,seats FROM rooms')).rows[0];
  const actor=seats[(await state(db,ids[0])).table!.turn],peer=ids.find(id=>id!==actor)!;
  await command(db,actor,randomUUID(),{kind:'away',room});
  await db.query("UPDATE accounts SET seen=now()-interval '28 seconds' WHERE id=$1",[actor]);
  await db.query("UPDATE rooms SET deadline=now()+interval '10 seconds' WHERE id=$1",[room]);
  await tickTurns(db);
  const seen=(await state(db,peer)).table!;
  assert.equal(seen.seats[seen.turn].offline,true);assert.equal(seen.seats[seen.turn].trusted,false);
  const back=(await state(db,actor)).table!;
  assert.equal(back.version,0);assert.equal(back.seats[back.turn].offline,false);
  assert.ok(back.hint);
  await command(db,actor,randomUUID(),{kind:'move',room,version:0,action:back.hint!});
  const before=await state(db,peer),left=await command(db,peer,randomUUID(),{kind:'leave',room});
  assert.equal(before.table!.exitPointCost,0);assert.equal(left.points,before.points);
  assert.equal(left.shorttickets,before.shorttickets);assert.ok(left.cooldownUntil);
});

test('不同玩法的团队和个人名次、流局及多响并列分别按赛果显示',()=>{
  const team=regionalDeal('够级');team.phase='done';team.order=[0,1,2,3,4,5];
  assert.deepEqual(placement(team,4,6),{outcome:'win',rank:5,rankLabel:'个人第5名'});
  team.order=[0,1,3,5,2,4];assert.equal(placement(team,0,6).outcome,'loss');
  team.order=[0,1,3,2,5,4];assert.equal(placement(team,0,6).outcome,'draw');
  const tiles=regionalDeal('血战到底');tiles.phase='done';tiles.mj.wins=[];
  assert.equal(placement(tiles,2,4).outcome,'draw');
  tiles.mj.wins=[1,2,0];
  assert.deepEqual(placement(tiles,2,4,[[1],[1,2],[0]]),{outcome:'win',rank:1,rankLabel:'并列第1名'});
  assert.equal(placement(tiles,0,4,[[1],[1,2],[0]]).rank,3);
  assert.equal(placement(tiles,0,4).rank,null);
  const running=regionalDeal('跑得快');running.phase='done';running.winner=2;running.order=[2,0,1];
  assert.equal(placement(running,0,3).rank,null);
});

test('历史分页仅含本人牌局，旧记录没有结束时间与流水时保留未知状态',async t=>{
  const db=await database();t.after(()=>db.close());
  const id=identity(await login(db)),other=identity(await login(db)),g={phase:'done'};
  await db.query(`INSERT INTO rooms(id,seats,opening,game,practice,created)
    SELECT 'old-'||s,jsonb_build_array($1::text,'bot1','bot2'),'[0,0,0]',$2,false,
    '2026-01-01'::timestamptz+s*interval '1 minute' FROM generate_series(1,21) s`,[id,JSON.stringify(g)]);
  const read=(actor:string,page:number)=>db.transaction(tx=>playerHistory(tx,actor,page));
  const first=await read(id,0),next=await read(id,1);
  assert.equal(first.rows.length,20);assert.equal(first.hasMore,true);
  assert.equal(next.rows.length,1);assert.equal(next.hasMore,false);assert.equal(next.rows[0].id,'old-1');
  assert.equal(first.rows[0].status,'unknown');assert.equal(first.rows[0].endedAt,null);assert.equal(first.rows[0].netCoins,null);assert.equal(first.rows[0].outcome,'unknown');
  assert.deepEqual(await read(other,0),{rows:[],hasMore:false});
  await assert.rejects(read(id,-1),/页码/);
});
