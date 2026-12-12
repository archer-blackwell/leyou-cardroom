import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {database,login,identity,state,command} from '../server/room.ts';
import {adminRead,adminWrite,type Staff} from '../server/admin-service.ts';
import type {VenueConfig} from '../server/venue-config.ts';

test('运营发布货架、奖池和通告：权限、旧版拒写和游戏端读取同一价格',async t=>{
  const db=await database();t.after(()=>db.close());
  const ops:Staff={id:'茶馆运营',role:'operations'},service:Staff={id:'茶馆客服',role:'service'};
  const cfg=await adminRead(db,ops,'venue') as VenueConfig;
  const publish=(config:VenueConfig,staff=ops)=>adminWrite(db,staff,{action:'saveVenue',key:randomUUID(),config,reason:'沙箱联调'});
  const board=cfg.catalog.find(i=>i.sku==='wood-board')!;board.coinPrice=3;board.price=60;
  await assert.rejects(publish(cfg,service),/无权/);
  const broken=structuredClone(cfg);broken.fortune.prizes[0].weight-=1;
  await assert.rejects(publish(broken),/100%/);
  await publish(cfg);await assert.rejects(publish(cfg),/刷新/);
  const id=identity(await login(db));
  assert.equal((await state(db,id)).goods.find(i=>i.sku===board.sku)?.coinPrice,3);
  const next=await adminRead(db,ops,'venue') as VenueConfig;
  next.catalog.find(i=>i.sku===board.sku)!.enabled=false;
  await publish(next);
  assert.equal((await state(db,id)).goods.some(i=>i.sku===board.sku),false);
  await assert.rejects(command(db,id,randomUUID(),{kind:'buy',sku:board.sku,currency:'coins'}),/下架/);
});
