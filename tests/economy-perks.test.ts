import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {command,database,identity,login,state,type Command} from '../server/room.ts';
import {defaultEconomy,economyFor,fundState,injectFund,setEconomy} from '../server/economy.ts';
import {report} from '../server/report.ts';

test('新手礼、双币购买、单向兑换、首充和累计权益保持资金平衡',async t=>{
  const db=await database();t.after(()=>db.close());
  const id=identity(await login(db)),act=(c:Command,k:string=randomUUID())=>command(db,id,k,c);
  const fresh=await state(db,id);
  assert.deepEqual([fresh.coins,fresh.points,fresh.shorttickets,fresh.teamtickets],[10,100,0,0]);
  assert.deepEqual(fresh.tiers.map(t=>[t.base,t.minimum]),[[1,1],[5,5],[20,20],[50,50]]);
  await assert.rejects(act({kind:'coupon'}),/积分可兑换场次券/);
  await assert.rejects(act({kind:'ad'}),/视频/);
  const [a,b]=await Promise.all([1,2].map(()=>act({kind:'exchange',coins:1},'one')));
  assert.equal(a.points,200);assert.equal(b.coins,9);
  const bought=await act({kind:'buy',sku:'back'});assert.equal(bought.points,0);
  await assert.rejects(act({kind:'buy',sku:'makeup'}),/积分/);
  assert.equal((await state(db,id)).coins,9);
  const mk=await act({kind:'buy',sku:'makeup',currency:'coins'});assert.equal(mk.coins,8);assert.equal(mk.bag.makeup,1);
  const first=await act({kind:'gift'});assert.equal(first.coins,68);
  assert.equal(first.bag['first-frame'],1);assert.equal(first.bag['high-ticket'],3);
  await assert.rejects(act({kind:'gift'}),/已领取/);
  await assert.rejects(act({kind:'buy',sku:'rich-frame'}),/仅支持元宝/);
  const rich=await act({kind:'buy',sku:'rich-frame',currency:'coins'});assert.equal(rich.coins,18);
  const small=await act({kind:'buy',sku:'teamticket',currency:'coins'});assert.equal(small.teamtickets,1);
  await assert.rejects(act({kind:'teamticket'}),/上限/);
  await assert.rejects(act({kind:'match',tier:2,useTicket:true}),/补给/);
  assert.equal((await act({kind:'signin'})).signin.reward.coins,1);
  await db.transaction(async tx=>{
    const {grant}=await import('../server/rewards.ts');
    await grant(tx,id,'test-funding',100,0,0,0,'privileges');
  });
  await act({kind:'adFree'});
  const vip=await act({kind:'exchange',coins:17});assert.equal(vip.perks.spentCoins,100);
  assert.equal(vip.perks.vip,true);assert.equal(vip.bag['vip-bubble'],1);
  const claims=await Promise.allSettled([0,1,2,3].map(()=>act({kind:'adSkip'})));
  assert.equal(claims.filter(x=>x.status==='fulfilled').length,3);
  const used=await state(db,id);assert.equal(used.perks.adFreeRemaining,0);
  assert.equal(used.points,vip.points+30);assert.equal(used.coins,vip.coins+3);
  assert.deepEqual((await db.query('SELECT * FROM ad_views')).rows,[]);
  const {audit,balance}=await report(db);assert.equal(audit.unmatched,0);
  assert.equal(Number(balance.fund)+Number(balance.players)+Number(balance.reserved)+Number(balance.burned),1000000);
});

test('渠道热配置独立，基金注资幂等，私房密码、规则、开局核销和预留退款生效',async t=>{
  const db=await database();t.after(()=>db.close());
  await db.transaction(async tx=>{
    await setEconomy(tx,'qq',{openingPoints:120,makeupCost:75,tiers:defaultEconomy.tiers.map((v,i)=>({...v,minimum:i===2?25:v.minimum}))});
    assert.equal((await economyFor(tx,'wechat')).openingPoints,100);
    assert.equal((await injectFund(tx,'admin','req',100,'补充额度')).balance,1000100);
    assert.equal((await injectFund(tx,'admin','req',100,'补充额度')).injected,100);
  });
  await assert.rejects(db.transaction(tx=>setEconomy(tx,'qq',{exchangeRate:101})),/固定/);
  await assert.rejects(db.transaction(tx=>injectFund(tx,'admin','req',101,'补充额度')),/冲突/);
  const ids=await Promise.all([0,1,2,3].map(async()=>identity(await login(db,'player','qq')))),host=ids[0];
  const act=(id:string,c:Command,k:string=randomUUID())=>command(db,id,k,c);
  const args={kind:'host',variant:'推倒胡',premium:true,password:'明前春雨42',rules:{turnSeconds:30}} as const;
  const v=await act(host,args,'create');assert.equal(v.economy.openingPoints,120);
  assert.equal(v.coins,8);assert.equal(v.perks.spentCoins,0);assert.equal(v.invite?.protected,true);
  await act(host,args,'create');await assert.rejects(act(host,{...args,password:'another'},'create'),/冲突/);
  await assert.rejects(act(ids[1],{kind:'join',code:v.invite!.code,password:'bad'}),/密码/);
  const {balance:held}=await report(db);assert.equal(held.reserved,2);
  const dismissed=await act(host,{kind:'dismiss'});assert.equal(dismissed.coins,10);assert.equal(dismissed.perks.spentCoins,0);
  const fresh=await act(host,args);for(const id of ids.slice(1))await act(id,{kind:'join',code:fresh.invite!.code,password:args.password});
  const opened=await state(db,host);assert.ok(opened.table);assert.equal(opened.perks.spentCoins,2);
  const {rows:[room]}=await db.query<{seconds:number;remaining:number}>("SELECT (terms->>'turnSeconds')::int seconds,extract(epoch FROM deadline-clock_timestamp())::float8 remaining FROM rooms WHERE id=$1",[opened.table.id]);
  assert.equal(room.seconds,30);assert.ok(room.remaining>25);
  const log=await db.query<{cmd:string}>("SELECT command::text cmd FROM operations");assert.ok(log.rows.every(x=>!x.cmd.includes(args.password)));
  const audit=await report(db);assert.equal(audit.audit.unmatched,0);assert.equal(audit.balance.reserved,0);
  assert.equal((await db.transaction(tx=>fundState(tx))).balance,1000100-40+2);
});

test('高级券只在真人高级桌开局核销，渠道录像和免广告共用日额度',async t=>{
  const db=await database();t.after(()=>db.close());
  const ids=await Promise.all([1,2,3].map(async()=>identity(await login(db))));
  for(const id of ids)await command(db,id,'gift',{kind:'gift'});
  const started=await command(db,ids[0],'queue',{kind:'match',tier:2,useTicket:true});
  assert.equal(started.perks.highTickets,3);
  for(const id of ids.slice(1))await command(db,id,'queue',{kind:'match',tier:2,useTicket:true});
  for(const id of ids){
    const v=await state(db,id);assert.equal(v.perks.highTickets,2);assert.ok(v.table);assert.equal(v.coins,70);
    assert.equal((await db.query("SELECT 1 FROM ledger WHERE actor=$1 AND kind='high-ticket-used'",[id])).rows.length,1);
  }
  const id=identity(await login(db));await command(db,id,'gift',{kind:'gift'});
  await command(db,id,'pass',{kind:'adFree'});await db.exec('UPDATE channel_limits SET mock_seconds=0,ad_limit=2');
  await command(db,id,'start',{kind:'adStart',view:'watched'});await command(db,id,'complete',{kind:'ad',view:'watched'});
  const remaining=await state(db,id);assert.equal(remaining.perks.adFreeRemaining,1);
  await command(db,id,'skip',{kind:'adSkip'});
  await assert.rejects(command(db,id,'skip2',{kind:'adSkip'}),/用完/);
  await assert.rejects(command(db,id,'start2',{kind:'adStart'}),/用完/);
  assert.equal((await db.query('SELECT 1 FROM ad_views WHERE finished IS NOT NULL')).rows.length,1);
});

