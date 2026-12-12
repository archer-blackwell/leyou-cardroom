import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { deal, move, practiceMove } from '../server/game.ts';
import { command, database, identity, login, state } from '../server/room.ts';
import { settle } from '../server/settlement.ts';

test('deals a complete deck, redeals after three passes, and recognises a leading pure plane', () => {
  const g = deal();
  assert.equal(new Set([...g.hands.flat(),...g.kitty]).size,54);
  const old = structuredClone(g);
  assert.throws(()=>move(g,(g.turn+1)%3,{kind:'bid',value:1}));
  assert.deepEqual(g,old);
  for (let i=0;i<3;i++) move(g,g.turn,{kind:'bid',value:0});
  assert.equal(g.version,3);
  assert.equal(g.calls,0);
  move(g,g.turn,{kind:'bid',value:3});
  const cards = [0,1,2,4,5,6,8,9,10,12,13,14];
  g.hands[g.turn] = [...cards,20];
  move(g,g.turn,{kind:'play',cards});
  assert.equal(g.last?.kind,'plane');
  move(g,g.turn,{kind:'pass'});
  move(g,g.turn,{kind:'pass'});
  assert.equal(g.last,null);
  assert.equal(g.turn,g.landlord);
});

test('full legal match reaches settlement; limited funds, odd shares and legacy caps balance', () => {
  for (let i=0;i<10;i++) {
    const g=deal();
    while(g.phase!=='done' && g.version<200) move(g,g.turn,practiceMove(g));
    assert.equal(g.phase,'done');
    assert.deepEqual(g.hands[g.winner],[]);
  }
  assert.deepEqual(settle([7,20,20],0,false,5,[10,10,10]), {
    theory:[-10,5,5],paid:[7,0,0],received:[0,4,3],unfunded:3,burned:0
  });
  assert.deepEqual(settle([0,5,7],0,true,10,[10,99,99]),{
    theory:[20,-10,-10],paid:[0,5,7],received:[10,0,0],unfunded:8,burned:2
  });
});

test('simultaneous match, settlement, retry, reward claims and full ledger reconciliation', async t => {
  const db=await database();
  t.after(()=>db.close());
  const ids=await Promise.all([0,1,2].map(async ()=>identity(await login(db,'threshold'))));
  const [a,b,c]=ids;
  const run=(actor:string,kind:'match'|'practice'|'ad'|'coupon',key:string=randomUUID()) => command(db,actor,key,{kind});
  await Promise.all([run(a,'match'),run(b,'match')]);
  const queued=(await db.query('SELECT queued_at FROM accounts WHERE id=$1',[a])).rows[0];
  await run(a,'match');
  assert.deepEqual((await db.query('SELECT queued_at FROM accounts WHERE id=$1',[a])).rows[0],queued);
  const admissions=await Promise.allSettled([run(c,'match'),run(c,'match')]);
  assert.equal(admissions.filter(r=>r.status==='fulfilled').length,1);
  const rooms=await db.query<{id:string;seats:string[];terms:unknown}>('SELECT * FROM rooms');
  assert.equal(rooms.rows.length,1);
  const {id,seats,terms}=rooms.rows[0];
  assert.deepEqual(new Set(seats),new Set(ids));
  assert.ok(terms);

  // Construct an in-progress, pre-admission-rule fixture, retaining the original global balance.
  const opening=[0,125,25];
  for (const [i,user] of seats.entries()) {
    await db.query('UPDATE accounts SET coins=$1 WHERE id=$2',[opening[i],user]);
    await db.query("INSERT INTO ledger(actor,kind,coins,ref) VALUES ($1,'fixture',$2,$3)",[user,opening[i]-1,id]);
  }
  await db.query('UPDATE fund SET coins=coins-147 WHERE id=1');
  const g=deal();
  Object.assign(g,{phase:'play',landlord:0,turn:0,hands:[[0],[4],[8]],bid:3,multiplier:1,version:12});
  await db.query('UPDATE rooms SET game=$1,opening=$2,terms=NULL WHERE id=$3',[JSON.stringify(g),JSON.stringify(opening),id]);
  const actor=seats[0];
  const finish={kind:'move',room:id,version:12,action:{kind:'play',cards:[0]}} as const;
  const end=(key:string)=>command(db,actor,key,{...finish,action:{kind:'play',cards:[0]}});
  const concurrent=await Promise.allSettled([end('final-a'),end('final-b')]);
  assert.equal(concurrent.filter(r=>r.status==='fulfilled').length,1);
  const acceptedKey=concurrent[0].status==='fulfilled'?'final-a':'final-b';
  const receipt=await end(acceptedKey);
  const snapshots=await Promise.all(seats.map(user=>state(db,user)));
  const result=snapshots[0].table!.result;
  for(const view of snapshots) assert.deepEqual(view.table!.result,result);
  assert.deepEqual(result.paid,[0,125,25]);
  assert.deepEqual(result.received,[100,0,0]);
  assert.equal(result.burned,50);
  assert.equal(result.unfunded,150);
  assert.equal((await db.query('SELECT * FROM ledger WHERE ref=$1 AND kind IN (\'settle\',\'burn\')',[id])).rows.length,4);
  await assert.rejects(run(seats[1],'match'));
  await db.query('UPDATE channel_limits SET mock_seconds=0 WHERE channel=$1',['wechat']);
  await command(db,actor,'start-share',{kind:'adStart',view:'share'});
  await Promise.all(Array.from({length:8},()=>command(db,actor,'shared-reward',{kind:'ad',view:'share'})));
  await assert.rejects(run(actor,'coupon','shared-reward'));
  for(let i=0;i<6;i++)await command(db,actor,'start-'+i,{kind:'adStart',view:'watch-'+i});
  const extra=await Promise.allSettled(Array.from({length:6},(_,i)=>command(db,actor,'complete-'+i,{kind:'ad',view:'watch-'+i})));
  assert.equal(extra.filter(r=>r.status==='fulfilled').length,4);
  assert.equal(receipt.points,115); // Opening 100 + first daily game 5 + first win 10.
  await assert.rejects(run(actor,'coupon'),/积分可兑换场次券/);
  await run(actor,'practice');
  assert.deepEqual(await end(acceptedKey),receipt);
  assert.notEqual((await state(db,actor)).table!.id,id);
  // Actor with zero balance still gets a practice table. Exhausted practice funding must not block completion.
  const train=seats[1];
  await run(train,'practice');
  const table=(await state(db,train)).table!;
  const practice=deal();
  Object.assign(practice,{phase:'play',landlord:0,turn:0,hands:[[0],[4],[8]],bid:1,version:5});
  await db.query('UPDATE rooms SET game=$1 WHERE id=$2',[JSON.stringify(practice),table.id]);
  const left=(await db.query<{coins:number}>('SELECT coins FROM fund')).rows[0].coins;
  await db.query('UPDATE fund SET coins=0');
  await command(db,train,'last',{kind:'move',room:table.id,version:5,action:{kind:'play',cards:[0]}});
  assert.equal((await state(db,train)).table!.result.bonus,0);
  assert.equal((await db.query('SELECT * FROM ledger WHERE ref=$1',[table.id])).rows.length,0);
  await db.query('UPDATE fund SET coins=$1',[left]);
  for (const expected of [1,0]) {
    await run(train,'practice');
    const next=(await state(db,train)).table!;
    await db.query('UPDATE rooms SET game=$1 WHERE id=$2',[JSON.stringify(practice),next.id]);
    const last={kind:'move',room:next.id,version:5,action:{kind:'play',cards:[0]}} as const;
    const play=()=>command(db,train,next.id,{...last,action:{kind:'play',cards:[0]}});
    const both=await Promise.all([play(),play()]);
    assert.deepEqual(both[0],both[1]);
    assert.equal(both[0].table!.result.bonus,expected);
  }
  assert.equal((await db.query<{coins:number}>('SELECT coins FROM fund')).rows[0].coins,left-1);
  const drift=await db.query(`SELECT a.id FROM accounts a JOIN ledger l ON l.actor=a.id
    GROUP BY a.id HAVING a.coins<>SUM(l.coins) OR a.points<>SUM(l.points)`);
  assert.deepEqual(drift.rows,[]);
  const global=await db.query<{total:number}>(`SELECT ((SELECT coins FROM fund)+(SELECT SUM(coins) FROM accounts)
    +(SELECT SUM(coins) FROM ledger WHERE kind='burn'))::int total`);
  assert.equal(global.rows[0].total,1000000);
});
