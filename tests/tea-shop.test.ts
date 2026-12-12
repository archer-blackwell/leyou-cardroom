import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { command, database, identity, login, state, type Command } from '../server/room.ts';

test('兑换、补签和好友房券对并发重试只扣一次', async t => {
  const db=await database();
  t.after(()=>db.close());
  const host=identity(await login(db));
  const act=(cmd:Command,key=randomUUID())=>command(db,host,key,cmd);
  await assert.rejects(act({kind:'buy',sku:'back'}),/积分/);
  await db.query('UPDATE accounts SET points=600 WHERE id=$1',[host]);
  const key=randomUUID();
  await Promise.all([act({kind:'buy',sku:'frame'},key),act({kind:'buy',sku:'frame'},key)]);
  await assert.rejects(act({kind:'buy',sku:'frame'}),/已拥有/);
  const card=await act({kind:'buy',sku:'makeup'});
  assert.deepEqual(card.bag,{frame:1,makeup:1,'welcome-box':1});
  assert.equal(card.points,450);

  // Six consecutive days end two days ago. Restoring yesterday after signing today wraps the cycle to one.
  await db.query(`INSERT INTO ledger(actor,kind,coins,points,ref,day)
    SELECT $1,'signin',0,0,'fixture-'||n,(now() AT TIME ZONE 'Asia/Shanghai')::date-n FROM generate_series(2,7) n`,[host]);
  const today=await act({kind:'signin'});
  const restore=randomUUID();
  await Promise.all([act({kind:'makeup'},restore),act({kind:'makeup'},restore)]);
  const restored=await act({kind:'makeup'},restore);
  assert.equal(restored.coins,today.coins);
  assert.equal(restored.points,today.points+50);
  assert.equal(restored.bag.makeup,undefined);
  assert.equal((await db.query<{streak:number}>('SELECT streak FROM accounts WHERE id=$1',[host])).rows[0].streak,1);
  await assert.rejects(act({kind:'makeup'}),/昨天已经签/);

  const paid=await act({kind:'buy',sku:'invite'});
  const open=()=>act({kind:'host',variant:'推倒胡'});
  const hosted=await open();
  assert.equal(hosted.points,paid.points);
  assert.equal(hosted.bag.invite,undefined);
  assert.equal(hosted.invite?.voucher,true);
  await Promise.all([act({kind:'dismiss'}),act({kind:'dismiss'})]);
  const reopened=await open();
  await db.exec("UPDATE invitations SET expires=now()-interval '1 minute'");
  await state(db,host);
  const expired=await state(db,host);
  assert.ok('bag' in expired);
  assert.equal(expired.bag.invite,1);
  assert.equal(expired.points,reopened.points);
  const final=await open();
  for(let i=0;i<3;i++)await command(db,identity(await login(db)),randomUUID(),{kind:'join',code:final.invite!.code});
  const started=await state(db,host);
  assert.ok('bag' in started);
  assert.ok(started.table);
  assert.equal(started.bag.invite,undefined);
  assert.equal(started.points,paid.points);
  const audit=await db.query<{kind:string;n:number}>("SELECT kind,count(*)::int n FROM ledger WHERE actor=$1 AND kind LIKE 'friend-voucher-%' GROUP BY kind ORDER BY kind",[host]);
  assert.deepEqual(audit.rows,[{kind:'friend-voucher-hold',n:3},{kind:'friend-voucher-release',n:2}]);
});

test('未实名可浏览大厅，充值和中高级桌仍须核验', async t=>{
  const db=await database();
  t.after(()=>db.close());
  const id=identity(await login(db));
  const k=randomUUID();
  await command(db,id,k,{kind:'signin'});
  await db.query("UPDATE accounts SET ageprofile='unverified' WHERE id=$1",[id]);
  const view=await state(db,id);
  assert.equal(view.profile.verified,false);
  assert.equal(view.table,null);
  await assert.rejects(command(db,id,randomUUID(),{kind:'gift'}),/实名/);
  await assert.rejects(command(db,id,randomUUID(),{kind:'match',tier:1}),/实名/);
  assert.equal((await command(db,id,randomUUID(),{kind:'match',tier:0})).waiting,true);
  await command(db,id,randomUUID(),{kind:'cancel'});
  await assert.rejects(command(db,id,randomUUID(),{kind:'regional',variant:'跑得快',tier:2}),/实名/);
  assert.ok((await command(db,id,randomUUID(),{kind:'practice'})).table);
  await assert.rejects(command(db,id,randomUUID(),{kind:'buy',sku:'makeup'}),/实名/);
});

test('轮到本人才能读到出牌提示，提示的牌全部属于本人', async t=>{
  const db=await database();
  t.after(()=>db.close());
  const ids=await Promise.all([0,1,2].map(async()=>identity(await login(db))));
  for(const id of ids)await command(db,id,randomUUID(),{kind:'match'});
  const views=await Promise.all(ids.map(id=>state(db,id)));
  const turn=views.findIndex(v=>v.table?.hint);
  assert.equal(views.filter(v=>v.table?.hint).length,1);
  const bid=views[turn].table!;
  const next=await command(db,ids[turn],randomUUID(),{kind:'move',room:bid.id,version:bid.version,action:{kind:'bid',value:3}});
  const table=next.table!;
  assert.equal(table.hint?.kind,'play');
  if(table.hint?.kind==='play')assert.ok(table.hint.cards?.length && table.hint.cards.every(c=>table.hand.includes(c)));
  await command(db,ids[turn],randomUUID(),{kind:'move',room:table.id,version:table.version,action:table.hint!});
});
