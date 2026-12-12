import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {database,identity,login,command,state} from '../server/room.ts';
import {pointSchema} from '../server/point-wallet.ts';

const today="(now() AT TIME ZONE 'Asia/Shanghai')::date";
test('漏签后按天重置，补齐本期只扣一次50积分且差额补足第七天',async t=>{
  const db=await database();t.after(()=>db.close());
  const actor=identity(await login(db));
  const fresh=await state(db,actor);
  assert.equal(fresh.signin.signedToday,false);
  assert.equal(fresh.signin.days[0].status,'today');
  assert.equal(fresh.signin.days.length,7);
  await assert.rejects(command(db,actor,randomUUID(),{kind:'makeup',day:'2000-01-01'}),/本期/);
  await db.query(`INSERT INTO ledger(actor,kind,ref,coins,points,day) SELECT $1,'signin','old-'||n,0,0,${today}-n FROM generate_series(2,6) n`,[actor]);
  const start=await state(db,actor);
  assert.equal(start.signin.streak,0);
  assert.equal(start.signin.reward.coins,0);
  const missed=start.signin.days.find(day=>day.status==='missed')!.day;
  await db.query('UPDATE accounts SET points=0 WHERE id=$1',[actor]);
  await assert.rejects(command(db,actor,randomUUID(),{kind:'makeup',day:missed}),/50 积分/);
  await db.query('UPDATE accounts SET points=100 WHERE id=$1',[actor]);
  const key=randomUUID();
  const signed=await Promise.all([1,2].map(()=>command(db,actor,key,{kind:'signin'})));
  assert.equal(signed[0].points,110);assert.equal(signed[1].signin.signedToday,true);
  const result=await Promise.allSettled([1,2].map(()=>command(db,actor,randomUUID(),{kind:'makeup',day:missed})));
  assert.equal(result.filter(x=>x.status==='fulfilled').length,1);
  const fixed=await state(db,actor);
  assert.equal(fixed.signin.streak,7);assert.equal(fixed.signin.days.filter(x=>x.status==='signed').length,7);
  assert.equal(fixed.points,100-50+50);
  assert.equal(fixed.coins,start.coins);
  assert.deepEqual(fixed.signin.days[6],{day:fixed.signin.today,status:'signed',coins:0,points:50});
  const {rows}=await db.query<{kind:string;points:number}>("SELECT kind,points FROM ledger WHERE actor=$1 AND kind IN ('signin-week','makeup-charge') ORDER BY kind",[actor]);
  assert.deepEqual(rows,[{kind:'makeup-charge',points:-50},{kind:'signin-week',points:40}]);
});

test('预警按七日内余额汇总，兑换FIFO、过期核销与重试一致',async t=>{
  const db=await database();t.after(()=>db.close());
  const actor=identity(await login(db));
  await db.query('UPDATE accounts SET points=120 WHERE id=$1',[actor]);
  await db.query('DELETE FROM point_lots WHERE actor=$1',[actor]);
  await db.query(`INSERT INTO point_lots VALUES ($1,${today}+1,40),($1,${today}+7,30),($1,${today}+8,50)`,[actor]);
  assert.equal((await state(db,actor)).expiringPoints.amount,70);
  const v=await command(db,actor,randomUUID(),{kind:'shortticket'});
  assert.equal(v.points,70);assert.equal(v.expiringPoints.amount,20);
  await db.query(`UPDATE point_lots SET expires=${today} WHERE actor=$1 AND expires=${today}+7`,[actor]);
  const wallet=await Promise.all([state(db,actor),state(db,actor)]);
  for(const w of wallet){assert.equal(w.points,50);assert.deepEqual(w.expiringPoints,{amount:0,date:null});}
  assert.deepEqual((await db.query("SELECT points FROM ledger WHERE actor=$1 AND kind='points-expired'",[actor])).rows,[{points:-20}]);
});

test('历史流水重建剩余批次，三个月到期落在目标月末并保持迁移幂等',async t=>{
  const db=await database();t.after(()=>db.close());
  const actor=identity(await login(db));
  await db.query("UPDATE ledger SET day='2023-11-30' WHERE actor=$1 AND kind='opening'",[actor]);
  await db.query("INSERT INTO ledger(actor,kind,ref,coins,points,day) VALUES($1,'fixture','new',0,40,'2024-11-30'),($1,'fixture','spent',0,-20,'2024-12-01')",[actor]);
  await db.query('UPDATE accounts SET points=50 WHERE id=$1',[actor]);
  await db.query('DELETE FROM point_lots WHERE actor=$1',[actor]);
  for(let i=0;i<2;i++)await db.transaction(tx=>tx.exec(pointSchema));
  assert.deepEqual((await db.query('SELECT expires::text,qty FROM point_lots WHERE actor=$1 ORDER BY expires',[actor])).rows,
    [{expires:'2024-02-29',qty:10},{expires:'2025-02-28',qty:40}]);
  assert.equal((await state(db,actor)).points,0);
});

test('退还好友房的积分保留原有效日期',async t=>{
  const db=await database();t.after(()=>db.close());
  const actor=identity(await login(db));
  await db.query('UPDATE accounts SET points=150 WHERE id=$1',[actor]);
  await db.query(`UPDATE point_lots SET expires=${today}+1 WHERE actor=$1`,[actor]);
  const held=await command(db,actor,randomUUID(),{kind:'host',variant:'推倒胡'});
  assert.equal(held.expiringPoints.amount,30);
  const released=await command(db,actor,randomUUID(),{kind:'dismiss'});
  assert.equal(released.expiringPoints.amount,150);
  assert.equal(released.points,150);
});
