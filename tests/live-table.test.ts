import {botProfile} from '../server/table-public.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {command,database,identity,login,state,tickTurns,watchState} from '../server/room.ts';
import {deal,landlordOps,move} from '../server/game.ts';
import {cardHints} from '../server/card-hints.ts';
import {patterns,beats} from '../shared/cards.ts';

test('四秒补位覆盖所有公开玩法，多个真人同桌，AI身份一致且免扣券',async t=>{
  const db=await database();t.after(()=>db.close());
  for(const variant of ['斗地主','跑得快','保皇','够级','推倒胡','血战到底']){
    const ids=await Promise.all([1,2].map(async()=>identity(await login(db))));
    const team=variant==='保皇'||variant==='够级';
    if(team)for(const id of ids)await command(db,id,randomUUID(),{kind:'buy',sku:'teamticket'});
    for(const id of ids)await command(db,id,randomUUID(),variant==='斗地主'?{kind:'match'}:{kind:'regional',variant});
    await db.query("UPDATE accounts SET queued_at=now()-interval '4.1 seconds' WHERE waiting");
    await tickTurns(db);
    const [a,b]=await Promise.all(ids.map(id=>state(db,id)));assert.ok(a.table?.practice);assert.equal(a.table.id,b.table!.id);
    assert.deepEqual(a.table.seats,b.table!.seats);assert.equal(a.table.seats.filter(s=>!s.bot).length,2);
    for(const seat of a.table.seats.filter(s=>s.bot)){
      assert.ok(seat.name);assert.match(seat.avatar,seat.gender==='男'?/^guest[0-2]$/:/^guest[3-5]$/);
    }
    assert.equal(a.teamtickets,Number(team));assert.equal(a.coins,b.coins);
  }
});

test('弱网延迟、响应丢失和重试、并发竞争、过牌广播与掉线接管后的完整快照',async t=>{
  const db=await database();t.after(()=>db.close());
  const ids=await Promise.all([0,1,2].map(async()=>identity(await login(db))));
  for(const id of ids)await command(db,id,randomUUID(),{kind:'match'});
  const {id:room,seats}= (await db.query<{id:string;seats:string[]}>('SELECT id,seats FROM rooms')).rows[0];
  const game=Object.assign(deal(),{phase:'play',hands:[[4,12,16],[8,20],[0,24]],landlord:0,turn:0,bid:1});
  await db.query('UPDATE rooms SET game=$1 WHERE id=$2',[JSON.stringify(game),room]);
  const play={kind:'move',room,version:0,action:{kind:'play',cards:[4]}} as const;
  const commandPlay=(id:string,key:string)=>command(db,id,key,{...play,action:{kind:'play',cards:[4]}});
  const first=(await state(db,seats[2])).table!;
  const query=(version:number)=>new URLSearchParams({room,version:String(version),presence:'000',phrase:''});
  const observing=watchState(db,seats[2],query(0));
  await wait(280);
  const attempts=await Promise.allSettled([commandPlay(seats[0],'slow-play'),commandPlay(seats[0],'slow-play'),
    command(db,seats[1],randomUUID(),{kind:'move',room,version:0,action:{kind:'pass'}})]);
  assert.deepEqual(attempts.map(a=>a.status),['fulfilled','fulfilled','rejected']);
  const broadcast=(await observing).table!;
  assert.equal(broadcast.version,1);assert.equal(broadcast.events.length,1);
  assert.deepEqual(broadcast.events[0].cards,[4]);assert.equal(broadcast.events[0].seat,0);
  // Drop the accepted response; the original key is retried after a simulated subway interruption.
  await wait(330);await commandPlay(seats[0],'slow-play');
  const beforePass=watchState(db,seats[2],query(1));
  await command(db,seats[1],randomUUID(),{kind:'move',room,version:1,action:{kind:'pass'}});
  const peer=(await beforePass).table!;
  assert.equal(peer.events[1].kind,'pass');assert.equal(peer.events[1].seat,1);
  await command(db,seats[2],randomUUID(),{kind:'away',room});
  assert.equal((await state(db,seats[0])).table!.seats[2].offline,true);
  // A poll sent before the app was hidden can reach the server after the away message.
  assert.equal((await watchState(db,seats[2],query(0))).table!.seats[2].offline,true);
  await db.query("UPDATE rooms SET deadline=now()+interval '12 seconds' WHERE id=$1",[room]);
  await tickTurns(db);
  assert.equal((await state(db,seats[0])).table!.version,2);
  // A transient disconnect keeps this turn available until its deadline or the reconnection grace expires.
  await db.query("UPDATE accounts SET seen=now()-interval '31 seconds' WHERE id=$1",[seats[2]]);
  await tickTurns(db);
  const restored=(await state(db,seats[2])).table!;
  assert.equal(restored.version,3);assert.equal(restored.seats[2].trusted,false);assert.equal(restored.seats[2].offline,false);
  const again=(await state(db,seats[0])).table!;
  assert.deepEqual(again.events,restored.events);assert.deepEqual(again.counts,restored.counts);assert.equal(again.turnDeadline,restored.turnDeadline);
  const journal=await db.query<{seat:number;version:number}>('SELECT seat,version FROM room_moves WHERE room_id=$1 ORDER BY version',[room]);
  assert.deepEqual(journal.rows,[{seat:0,version:1},{seat:1,version:2},{seat:2,version:3}]);
  const publicLog=await db.query<{public_event:unknown}>('SELECT public_event FROM room_moves WHERE room_id=$1 ORDER BY version',[room]);
  assert.deepEqual(publicLog.rows.map(row=>row.public_event),restored.events);
  assert.equal(restored.events[0].label,'单张');
  assert.equal(restored.events[1].label,'不出');
  assert.deepEqual(restored.hand.length,restored.counts[2]);assert.equal(first.events.length,0);
});

test('叫抢与加倍可按座位依次完成，提示从最小同型开始并保留炸弹和飞机',()=>{
  const g=deal();move(g,g.turn,{kind:'option',value:'叫地主'});move(g,g.turn,{kind:'option',value:'抢地主'});
  move(g,g.turn,{kind:'option',value:'不叫'});assert.equal(g.phase,'double');
  for(const choice of ['加倍','不加倍','不加倍']){
    assert.deepEqual(landlordOps(g,g.turn),['加倍','不加倍']);move(g,g.turn,{kind:'option',value:choice});
  }
  assert.equal(g.turn,g.landlord);assert.equal(g.phase,'play');assert.equal(g.multiplier,2);
  const pair={kind:'pair',high:1,length:2};
  const pairs=cardHints([0,1,2,3,8,9,16,17,52,53],pair);
  assert.deepEqual(pairs,[[8,9],[16,17],[0,1,2,3],[52,53]]);
  const target={kind:'plane-singles',high:2,length:8};
  const planes=cardHints([12,13,14,16,17,18,20,24,28],target);
  assert.ok(planes.length>=2);assert.ok(planes.every(cards=>patterns(cards).some(p=>beats(p,target))));
});

test('七天内麻将占比严格超过六成才推荐麻将，好友房重玩回到初级',async t=>{
  const db=await database();t.after(()=>db.close());
  const id=identity(await login(db));
  let view=await state(db,id);assert.equal(view.recommendation,'扑克');assert.equal(view.lastCompleted,null);
  async function completed(variant:string,days:number,social=false){
    const game={...deal(),phase:'done',variant,winner:0,order:[0],mj:{wins:[0]}};
    await db.query(`INSERT INTO rooms(id,seats,opening,game,practice,terms,finished) VALUES
      ($1,$2,$3,$4,false,$5,now()-$6::int*interval '1 day')`,
      [randomUUID(),JSON.stringify([id,'bot1','bot2']),JSON.stringify([100,0,0]),JSON.stringify(game),JSON.stringify({social,base:200}),days]);
  }
  for(const variant of ['推倒胡','血战到底','推倒胡','跑得快','跑得快'])await completed(variant,2);
  await completed('血战到底',8);
  view=await state(db,id);assert.equal(view.recommendation,'扑克');
  await completed('推倒胡',0,true);
  view=await state(db,id);assert.equal(view.recommendation,'麻将');assert.deepEqual(view.lastCompleted,{variant:'推倒胡',social:true,practice:false,tier:0});
});

test('同局六席使用不同的头像，重连保持昵称与性别一致',()=>{
  for(let i=0;i<50;i++){
    const profiles=Array.from({length:6},(_,seat)=>botProfile('茶桌'+i,seat));
    assert.equal(new Set(profiles.map(p=>p.avatar)).size,6);
    assert.deepEqual(profiles[2],botProfile('茶桌'+i,2));
  }
});
