import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { carryTribute,regionalDeal,regionalMove,regionalView,regionBot,isTeam,isTiles,variants,won,type Regional } from '../server/regional.ts';
import { isHu,tileMove,tileOps } from '../server/mahjong.ts';
import { command,database,identity,login,state } from '../server/room.ts';

test('跑得快首手必须含指定三，有牌必跟',()=>{
  const g=regionalDeal('跑得快');
  assert.deepEqual(g.hands.map(h=>h.length),[16,16,16]);
  g.turn=0;g.hands=[[0,9],[4,10],[8]];
  assert.throws(()=>regionalMove(g,0,{kind:'play',cards:[9]}));
  regionalMove(g,0,{kind:'play',cards:[0]});
  assert.throws(()=>regionalMove(g,1,{kind:'pass'}));
});

test('保皇册封、暗保保密、揭示与双方名次',()=>{
  const g=regionalDeal('保皇'),royal=g.emperor;
  assert.equal(new Set(g.hands.flat()).size,216);
  assert.ok(g.hands[royal].includes(53));
  for(let seat=0;seat<g.hands.length;seat++)assert.equal(regionalView(g,seat).guard,undefined);
  const chosen=regionalView(g,royal).eligible[0];
  regionalMove(g,royal,{kind:'option',value:'册封',cards:[chosen]});
  assert.equal(g.mark%54,chosen%54);
  assert.equal(regionalView(g,royal).turn,-1);
  assert.equal(regionalView(g,royal).guard,undefined);
  assert.equal(regionalView(g,g.guard).guard,g.guard);
  assert.deepEqual(regionalView(g,royal).ops,[]);
  regionalMove(g,g.guard,{kind:'option',value:'暗保'});
  assert.equal(regionalView(g,royal).guard,undefined);
  assert.equal(g.turn,royal);
  g.turn=g.guard;g.hands[g.guard]=[g.mark,0];
  regionalMove(g,g.guard,{kind:'play',cards:[g.mark]});
  const version=g.version;
  regionalMove(g,g.turn,{kind:'pass'});
  assert.equal(regionalView(g,royal).specialVersion,version);
  assert.ok(g.revealed);
  const others=g.hands.map((_,i)=>i).filter(i=>i!==royal&&i!==g.guard);
  g.order=[...others.slice(0,1),royal,g.guard,...others.slice(1)];
  assert.equal(won(g,royal),true);
  g.order=[royal,...others,g.guard];
  assert.equal(g.hands.some((_,i)=>won(g,i)),false);
  g.order=[others[0],others[1],g.guard,royal,others[2]];
  assert.equal(won(g,others[0]),true);
});

test('够级闷贡、解烧、烧成及续局交贡保持完整牌堆',()=>{
  const g=regionalDeal('够级');
  g.turn=0;g.hands=[[0,48],[53],[8],[12],[16],[20]];
  regionalMove(g,0,{kind:'play',cards:[48]});
  assert.throws(()=>regionalMove(g,1,{kind:'play',cards:[53]}));
  regionalMove(g,1,{kind:'option',value:'烧牌',cards:[53]});
  assert.deepEqual(g.debts,[{from:0,to:1,reason:'闷贡',count:1},{from:0,to:1,reason:'烧贡',count:1}]);
  g.phase='done';g.order=[1,2,3,4,5,0];g.opened.fill(true);
  const after=regionalDeal('够级');
  const card=after.hands.flat().find(c=>c===53)!;
  const holder=after.hands.findIndex(h=>h.includes(card));
  if(holder!==0){
    const i=after.hands[holder].indexOf(card);
    [after.hands[holder][i],after.hands[0][0]]=[after.hands[0][0],after.hands[holder][i]];
  }
  carryTribute(after,g);
  assert.equal(after.transfers![0].reason,'闷贡');
  assert.equal(after.turn,1);
  assert.equal(new Set(after.hands.flat()).size,216);
  const interrupted=regionalDeal('够级');
  interrupted.hands=[[0,48],[52,8],[53,4],[16],[20],[24]];interrupted.turn=0;
  regionalMove(interrupted,0,{kind:'play',cards:[48]});
  regionalMove(interrupted,1,{kind:'option',value:'烧牌',cards:[52]});
  regionalMove(interrupted,2,{kind:'option',value:'烧牌',cards:[53]});
  assert.equal(interrupted.burnTarget,1);
  assert.equal(interrupted.debts!.some(d=>d.reason==='烧贡'),false);
});

test('血战定缺、不能吃、一炮多响后继续；推倒胡可吃，碰后不能自摸',()=>{
  const waiting=[0,4,8,12,16,20,24,28,32,36,37,38,40];
  assert.ok(isHu([...waiting,41],-1));
  assert.equal(isHu([...waiting,41],0),false);
  const g=regionalDeal('血战到底');
  for(let i=0;i<4;i++)tileMove(g,'缺条',[]);
  g.hands=[[41,72],[...waiting],[],[48,52]];
  // Two disjoint physical hands waiting on the same pair. The second uses a different triple.
  g.hands[2]=[1,5,9,13,17,21,25,29,33,44,45,46,42];
  assert.throws(()=>tileMove(g,'出牌',[41]));
  g.hands[0]=[41];tileMove(g,'出牌',[41]);
  assert.deepEqual(tileOps(g),['胡','过']);
  tileMove(g,'胡',[]);tileMove(g,'胡',[]);
  assert.deepEqual(g.mj.wins,[1,2]);assert.equal(g.turn,3);assert.equal(g.phase,'play');
  const gd=regionalDeal('推倒胡');
  gd.turn=0;gd.hands=[[4],[0,8,12],[16,20],[24,28]];
  tileMove(gd,'出牌',[4]);assert.ok(tileOps(gd).includes('吃1'));
  tileMove(gd,'吃1',[]);assert.deepEqual(tileOps(gd),['出牌']);assert.equal(gd.mj.melds[1][0].length,3);
});

for(const variant of variants)test(variant+' 真实入场、连续整局、资金流水核对',async t=>{
  const db=await database();t.after(()=>db.close());
  const n=regionalDeal(variant).hands.length;
  const ids=await Promise.all(Array.from({length:n},async()=>identity(await login(db))));
  for(const id of ids){
    await command(db,id,randomUUID(),{kind:'signin'});
    if(isTeam(variant))await command(db,id,randomUUID(),{kind:'buy',sku:'teamticket'});
    if(variant==='推倒胡'){
      await db.query('UPDATE accounts SET points=points+50 WHERE id=$1',[id]);
      await db.query("INSERT INTO ledger(actor,kind,coins,points,ref) VALUES($1,'test_grant',0,50,'shop')",[id]);
      await command(db,id,randomUUID(),{kind:'shortticket'});
    }
    await command(db,id,randomUUID(),{kind:'regional',variant,useTicket:variant==='推倒胡'&&id===ids[0]});
  }
  const room=(await state(db,ids[0])).table!.id;
  const get=async()=>(await db.query<{game:Regional;seats:string[]}>('SELECT game,seats FROM rooms WHERE id=$1',[room])).rows[0];
  const {seats,game}=await get();
  // Drive the same server state machine while checking every authoritative command/version.
  let latest;
  while(game.phase==='play' && game.version<1600){
    const seat=game.turn,version=game.version,action=regionBot(game);
    latest=await command(db,seats[seat],randomUUID(),{kind:'move',room,version,action});
    regionalMove(game,seat,action);
  }
  assert.equal(game.phase,'done');assert.equal(latest!.table!.phase,'done');
  const result=latest!.table!.result.amounts as number[];
  assert.equal(result.reduce((a,b)=>a+b,0),0);
  if(!isTiles(variant)&&game.hands.some((_,i)=>won(game,i))){
    const winners=result.filter((_,i)=>won(game,i)),losers=result.filter((_,i)=>!won(game,i));
    assert.ok(losers.every(n=>n===-1));
    assert.ok(winners.every(n=>n===Math.floor(losers.length/winners.length)||n===Math.ceil(losers.length/winners.length)));
  }else assert.ok(result.every(n=>n===0));
  const audit=await db.query<{coins:number;total:number;teamtickets:number;issued:number}>(`SELECT a.id,a.coins,SUM(l.coins)::int total,
    a.teamtickets,SUM(l.teamtickets)::int issued FROM accounts a JOIN ledger l ON a.id=l.actor GROUP BY a.id`);
  for(const row of audit.rows){assert.equal(row.coins,row.total);assert.equal(row.teamtickets,row.issued);}
  if(variant==='推倒胡'){
    for(const id of ids)assert.equal((await state(db,id)).shorttickets,id===ids[0]?0:1);
  }
  const fees=(await db.query<{paid:number}>("SELECT COALESCE(-SUM(coins),0)::int paid FROM ledger WHERE ref=$1 AND kind='admit'",[room])).rows[0].paid;
  assert.equal(fees,0);
  if(variant==='够级'){
    await assert.rejects(command(db,ids[0],randomUUID(),{kind:'regional',variant}),/券/);
    await db.query("UPDATE ledger SET day=day-1 WHERE kind='shop-teamticket'");
    for(const id of [...ids].reverse()){
      // Supply the coupon-shop points normally earned over multiple days.
      await db.query('UPDATE accounts SET points=points+80 WHERE id=$1',[id]);
      await db.query("INSERT INTO ledger(actor,kind,coins,points,ref) VALUES($1,'test_grant',0,80,$2)",[id,room]);
      await command(db,id,randomUUID(),{kind:'teamticket'});
      await command(db,id,randomUUID(),{kind:'regional',variant});
    }
    const rematch=(await state(db,ids[0])).table!;
    assert.notEqual(rematch.id,room);
    const saved=(await db.query<{seats:string[];game:Regional}>('SELECT seats,game FROM rooms WHERE id=$1',[rematch.id])).rows[0];
    assert.deepEqual(saved.seats,seats);
    while(saved.game.pendingTribute?.length){
      const giver=saved.game.turn,version=saved.game.version;
      assert.deepEqual(regionalView(saved.game,giver).ops,['进贡']);
      await command(db,seats[giver],randomUUID(),{kind:'move',room:rematch.id,version,action:{kind:'option',value:'进贡'}});
      saved.game=(await db.query<{game:Regional}>('SELECT game FROM rooms WHERE id=$1',[rematch.id])).rows[0].game;
    }
    assert.equal(saved.game.turn,game.order[0]);
    assert.ok(Array.isArray(saved.game.transfers));
  }
});

test('团队超时补位免票免台费，退出冷却、同阵容再赛',async t=>{
  const db=await database();t.after(()=>db.close());
  const id=identity(await login(db,'threshold'));
  await command(db,id,'buy-ticket',{kind:'teamticket'});
  await command(db,id,'queue',{kind:'regional',variant:'够级'});
  await db.query("UPDATE accounts SET queued_at=now()-interval '31 seconds' WHERE id=$1",[id]);
  const view=await state(db,id);
  assert.ok(view.table!.practice);assert.equal(view.coins,1);assert.equal(view.teamtickets,1);
  const room=view.table!.id;
  await assert.rejects(command(db,id,'stale',{kind:'leave',room:'old'}));
  await Promise.all([command(db,id,'leave',{kind:'leave',room}),command(db,id,'leave',{kind:'leave',room})]);
  await assert.rejects(command(db,id,'cool',{kind:'regional',variant:'够级'}),/冷却/);
  const closed=(await db.query<{game:Regional}>('SELECT game FROM rooms WHERE id=$1',[room])).rows[0].game;
  assert.notEqual(closed.phase,'done');assert.deepEqual(closed.auto,[view.table!.seat]);
  const next=await command(db,id,'again',{kind:'regional',variant:'够级',practice:true});
  assert.notEqual(next.table!.id,room);
  const g=(await db.query<{game:Regional}>('SELECT game FROM rooms WHERE id=$1',[next.table!.id])).rows[0].game;
  assert.equal(g.pendingTribute?.length??0,0);
  assert.equal(next.teamtickets,1);assert.equal(next.coins,1);
  assert.equal((await db.query("SELECT 1 FROM ledger WHERE ref=$1 AND kind IN ('admit','settle','practice')",[room])).rows.length,0);
});
