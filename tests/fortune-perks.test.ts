import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {command,database,identity,login,state} from '../server/room.ts';
import {venueConfig,saveVenueConfig} from '../server/venue-config.ts';
import {doubleWins,settlementPerks} from '../server/tea-fortune.ts';

test('shop honors hidden SKUs and confirmed prices; one daily fortune grants once and announces the actual reward',async t=>{
  const db=await database();t.after(()=>db.close());
  const id=identity(await login(db)),spectator=identity(await login(db)),act=(cmd:any,key=randomUUID())=>command(db,id,key,cmd);
  await db.transaction(async tx=>{
    const v=await venueConfig(tx);
    v.fortune.prizes=[{sku:'coins',quantity:3,weight:10000,rarity:'极品'}];
    v.catalog.find(x=>x.sku==='ad-pass')!.enabled=false;
    v.catalog.find(x=>x.sku==='marble-board')!.coinPrice=3;
    await saveVenueConfig(tx,v);
  });
  await assert.rejects(act({kind:'buy',sku:'ad-pass',currency:'coins'}),/下架/);
  await assert.rejects(act({kind:'buy',sku:'marble-board',currency:'coins',quote:8}),/售价/);
  assert.equal((await act({kind:'buy',sku:'marble-board',currency:'coins',quote:3})).equipped.board,'marble-board');
  const before=await state(db,id),{version:revision}=before.fortune;
  await assert.rejects(act({kind:'fortune',revision:revision-1}),/已更新/);
  const key=randomUUID(),a={kind:'fortune',revision};
  const [first,again]=await Promise.all([act(a,key),act(a,key)]);
  assert.equal(first.coins,before.coins+3);assert.equal(first.coins,again.coins);
  await assert.rejects(act(a),/今日/);
  const observed=await state(db,spectator);assert.match(observed.fortune.notices[0].body,/金元宝 × 3/);
  assert.equal(observed.fortune.today,null);assert.deepEqual(observed.fortune.prizes.map(p=>p.weight),[10000]);
  const funds=await db.query<{n:number}>('SELECT coins n FROM fund');
  assert.equal(funds.rows[0].n,1000000-20+3-3);
});

test('win bonus and optional loss reimbursement consume exactly one card from funded settlement only',async t=>{
  const db=await database();t.after(()=>db.close());
  const id=identity(await login(db)),act=(cmd:any,key=randomUUID())=>command(db,id,key,cmd);
  await db.query("INSERT INTO inventory VALUES($1,'loss-waiver',2),($1,'double-win',2)",[id]);
  const training=(await act({kind:'practice'})).table!;
  const rid=training.id,cmd={kind:'lossWaiver',room:rid};
  await assert.rejects(act(cmd),/结算/);
  await db.query("UPDATE rooms SET practice=false WHERE id=$1",[rid]);
  await db.query("UPDATE rooms SET game=jsonb_set(game,'{phase}','\"done\"') WHERE id=$1",[rid]);
  await assert.rejects(act(cmd),/没有可免除/);
  await db.query("INSERT INTO ledger(actor,kind,ref,coins) VALUES($1,'settle',$2,-3),($1,'settle','bonus-room',2)",[id,rid]);
  const opening=await state(db,id),balance=opening.coins;
  await db.exec('UPDATE fund SET coins=0');
  await assert.rejects(act(cmd),/额度/);
  await db.transaction(tx=>doubleWins(tx,'bonus-room'));
  assert.deepEqual((await state(db,id)).bag,opening.bag);
  await db.exec('UPDATE fund SET coins=10');
  await db.transaction(tx=>doubleWins(tx,'bonus-room'));await db.transaction(tx=>doubleWins(tx,'bonus-room'));
  const key=randomUUID();const [ok,retry]=await Promise.all([act(cmd,key),act(cmd,key)]);
  assert.equal(ok.coins,balance+5);assert.equal(retry.coins,ok.coins);
  assert.deepEqual(ok.table?.perks,{loss:3,refunded:3,double:0});
  assert.equal(ok.bag['loss-waiver'],1);assert.equal(ok.bag['double-win'],1);
  await assert.rejects(act(cmd),/已免扣/);
  assert.equal((await db.transaction(tx=>settlementPerks(tx,id,'bonus-room'))).double,2);
  assert.equal((await db.query<{coins:number}>('SELECT coins FROM fund')).rows[0].coins,5);
});

test('legacy ad-free and direct purchase both obey the catalog; a fortune pass extends the actual entitlement',async t=>{
  const db=await database();t.after(()=>db.close());
  const id=identity(await login(db)),act=(cmd:any)=>command(db,id,randomUUID(),cmd);
  await db.query('INSERT INTO economy_policies(channel,config) VALUES($1,$2) ON CONFLICT(channel) DO UPDATE SET config=excluded.config',['wechat',JSON.stringify({adFreePrice:2})]);
  const first=await state(db,id);assert.equal(first.goods.find(g=>g.sku==='ad-free')!.coinPrice,2);
  const paid=await act({kind:'adFree'});assert.equal(paid.coins,first.coins-2);assert.ok(paid.perks.adFreeUntil);
  await db.transaction(async tx=>{const v=await venueConfig(tx);v.catalog.find(c=>c.sku==='ad-free')!.enabled=false;
    v.fortune.prizes=[{sku:'ad-free',weight:10000,rarity:'极品',quantity:1}];await saveVenueConfig(tx,v);});
  await assert.rejects(act({kind:'adFree'}),/下架/);
  await assert.rejects(act({kind:'buy',sku:'ad-free',currency:'coins'}),/下架/);
  const prize=await act({kind:'fortune',revision:1});
  assert.equal(Date.parse(prize.perks.adFreeUntil!)-Date.parse(paid.perks.adFreeUntil!),7*86400000);
  assert.equal(prize.bag['ad-free'],undefined);
  await db.transaction(async tx=>{const v=await venueConfig(tx),row=v.catalog.find(c=>c.sku==='ad-free')!;row.enabled=true;row.coinPrice=4;await saveVenueConfig(tx,v);});
  await assert.rejects(act({kind:'buy',sku:'ad-free',currency:'coins',quote:2}),/售价/);
  const bought=await act({kind:'buy',sku:'ad-free',currency:'coins',quote:4});assert.equal(bought.coins,paid.coins-4);
});
