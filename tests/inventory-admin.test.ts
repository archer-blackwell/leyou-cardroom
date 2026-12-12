import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {database,login,identity,state,command} from '../server/room.ts';
import {serveAdmin} from '../server/admin-http.ts';
import {seedStaff,sessionStaff} from '../server/admin-auth.ts';
import {publicNumber} from '../server/profile.ts';
import {report} from '../server/report.ts';
import {expireStock,stockSchema,type Library} from '../server/inventory.ts';

test('统一运营台道具接口、领取幂等、批次时效和权限',async t=>{
  const db=await database();t.after(()=>db.close());
  const keys={super:randomUUID(),operations:randomUUID(),service:randomUUID()};
  const roles=['super','operations','service'] as const;
  await seedStaff(db,roles.map(role=>({role,id:role,key:keys[role]})));
  const server=createServer((req,res)=>{void serveAdmin(req,res,db,{user:h=>sessionStaff(db,h),tag:()=>undefined});});
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done));
  t.after(()=>new Promise<void>(done=>server.close(()=>done())));
  const base='http://127.0.0.1:'+(server.address() as {port:number}).port+'/admin/api/';
  const request=(path:string,token?:string,body?:object)=>fetch(base+path,{method:body?'POST':'GET',
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body&&JSON.stringify(body)});
  const [superuser,ops,support]=await Promise.all(roles.map(async role=>{
    const res=await request('login','',{username:role==='super'?'admin':role,password:keys[role],device:role});
    assert.equal(res.status,200);return (await res.json()).token as string;
  }));
  const call=async(token:string,action:string,values:object,key:string=randomUUID())=>{
    const res=await request('action',token,{action,key,reason:' 校验库存 ',...values});
    const {ok,error}=await res.json();
    if(res.ok)assert.equal(ok,true,error);
    return res.status;
  };
  const cfg=async()=>(await request('inventoryConfig',ops)).json() as Promise<Library>;
  const actor=identity(await login(db,'player','qq')),uid=publicNumber(actor);
  const read=async()=>((await request('inventory?uid='+uid,ops)).json());
  const mail=(attachments:{type:string;qty:number}[])=>({title:'茶馆来信',body:'请查收',uid,attachments});
  const claim=async()=>{
    const view=await state(db,actor),id=view.mail.find(m=>!m.claimed&&m.title==='茶馆来信')!.id;
    await Promise.all([0,1].map(()=>command(db,actor,randomUUID(),{kind:'claimMail',mail:id})));
    return state(db,actor);
  };

  await t.test('角色权限、初始有效期和旧渠道配置兼容',async()=>{
    const superGrants=(await (await request('me',superuser)).json()).grants;
    const opGrants=(await (await request('me',ops)).json()).grants;
    for(const action of ['inventory','inventoryConfig','saveInventory','deductItem']){
      assert.ok(superGrants.includes(action));assert.equal(opGrants.includes(action),action!=='deductItem');
    }
    assert.equal((await request('inventory?uid='+uid,support)).status,403);
    assert.equal((await request('inventoryConfig',support)).status,403);
    const tiers=['听雨茶席','品茗茶席','斗茶茶席'].map((name,n)=>({name,base:n+1,minimum:n+1,fee:0}));
    assert.equal(await call(ops,'configure',{channel:'qq',opening:10,adLimit:5,economy:{tiers}}),200);
    const view=await state(db,actor);assert.equal(view.tiers.length,4);
    assert.equal(view.tiers[3].name,'问鼎茶席');
    assert.equal(await call(ops,'mail',mail([{type:'counter-day',qty:1},{type:'ad-free',qty:1}])),200);
    const after=await claim();
    assert.equal(after.perks.adFreeRemaining,3);assert.equal(after.bag['ad-free'],undefined);
    const first=after.stock.find(s=>s.sku==='counter-day')!;
    assert.ok(Date.parse(first.expiresAt!)>Date.now()+23*3600000);
    assert.ok(Date.parse(first.expiresAt!)<=Date.now()+24*3600000);
  });

  await t.test('大于 5000 字节的配置、乐观锁和重复投递',async()=>{
    const config=await cfg();
    config.items.push({...config.items[0],sku:'tea-cup',name:'茶盏',icon:'tea',days:1,stackable:false});
    config.items.filter(i=>['shortticket','teamticket','loss-waiver','lucky-hand'].includes(i.sku)).forEach(i=>i.days=2);
    assert.ok(Buffer.byteLength(JSON.stringify(config))>5000);
    const key=' '+randomUUID()+' ';
    const save=()=>call(ops,'saveInventory',{config},key);
    assert.deepEqual(await Promise.all([save(),save()]),[200,200]);
    assert.equal((await cfg()).version,1);
    assert.equal(await call(ops,'saveInventory',{config}),400);
    await db.exec(stockSchema);assert.equal((await cfg()).version,1);
    const item={type:'tea-cup',qty:3};
    assert.equal(await call(ops,'mail',mail([item,item])),400);
    assert.equal(await call(ops,'mail',mail([{type:'invalid',qty:1}])),400);
    const deliver=()=>call(ops,'mail',mail([item,{type:'shortticket',qty:2},{type:'teamticket',qty:1},{type:'lucky-hand',qty:1}]),'tea-mail');
    assert.deepEqual(await Promise.all([deliver(),deliver()]),[200,200]);
    const received=await claim();
    assert.equal(received.bag['tea-cup'],3);
    assert.equal(received.shorttickets,2);assert.equal(received.teamtickets,1);
    const cups=received.stock.filter(s=>s.sku==='tea-cup');
    assert.equal(cups.length,1);assert.equal(cups[0].stackable,false);assert.equal(cups[0].qty,3);
    assert.equal('blockedWords' in received.inventory,false);
  });

  await t.test('含元宝的嵌套礼包校验修改和发送权限，验证失败回滚',async()=>{
    const config=await cfg(),box=config.items.find(i=>i.sku==='festival-box')!;
    const msg=mail([{type:box.sku,qty:1}]);
    assert.equal(await call(ops,'mail',msg),400);
    assert.equal(await call(superuser,'mail',msg),403);
    assert.equal(await call(superuser,'mail',{...msg,password:keys.super}),200);
    await claim();
    box.rewards[0].qty++;
    assert.equal(await call(ops,'saveInventory',{config}),403);
    assert.equal(await call(superuser,'saveInventory',{config,password:keys.operations}),403);
    assert.equal((await cfg()).version,config.version);
    assert.equal(await call(superuser,'saveInventory',{config,password:keys.super}),200);
    const bad=await cfg();
    bad.items.find(i=>i.sku==='pouch')!.rewards[0].weight--;
    assert.equal(await call(superuser,'saveInventory',{config:bad,password:keys.super}),400);
    const cyclic=await cfg();
    cyclic.items.find(i=>i.sku==='pouch')!.rewards[0].type=box.sku;
    assert.equal(await call(superuser,'saveInventory',{config:cyclic,password:keys.super}),400);
    assert.equal((await cfg()).version,config.version+1);
  });

  await t.test('不同批次不互相覆盖，扣除仅限超管本人，审计和重复提交一致',async()=>{
    const config=await cfg();
    config.items.find(i=>i.sku==='tea-cup')!.days=0;
    assert.equal(await call(ops,'saveInventory',{config}),200);
    assert.equal(await call(ops,'mail',mail([{type:'tea-cup',qty:2}])),200);await claim();
    const cups=async()=>(await read()).items.filter((i:any)=>i.sku==='tea-cup');
    const rows=await cups();assert.deepEqual(rows.map((r:any)=>r.qty),[3,2]);
    assert.equal(rows[1].expiresAt,null);
    const data={uid,sku:'tea-cup',qty:2,password:keys.super};
    assert.equal(await call(ops,'deductItem',data),403);
    assert.equal(await call(superuser,'deductItem',{...data,password:keys.operations}),403);
    assert.equal(await call(superuser,'deductItem',{...data,qty:6}),400);
    assert.equal(await call(superuser,'deductItem',{...data,reason:' '}),400);
    const deduct=()=>call(superuser,'deductItem',data,' once ');
    assert.deepEqual(await Promise.all([deduct(),deduct()]),[200,200]);
    assert.equal(await call(superuser,'deductItem',{...data,qty:1},'once'),409);
    assert.deepEqual((await cups()).map((r:any)=>r.qty),[1,2]);
    const audit=await db.query<any>("SELECT * FROM admin_audit WHERE actor='super' AND request='once'");
    assert.equal(audit.rows.length,1);assert.equal(audit.rows[0].verification,'密码');
    assert.equal(audit.rows[0].reason,'校验库存');assert.equal(audit.rows[0].target_uid,uid);
    assert.ok(!JSON.stringify(audit.rows[0]).includes(keys.super));
    assert.equal(await call(superuser,'deductItem',{...data,sku:'shortticket',qty:1}),200);
    assert.equal((await report(db)).audit.unmatched,0);
  });

  await t.test('到期不扣永久库存，清理手气卡和待匹配席位，场次券可对账',async()=>{
    const revision=(await cfg()).version;
    await command(db,actor,randomUUID(),{kind:'useItem',sku:'lucky-hand',revision});
    const queued=await command(db,actor,randomUUID(),{kind:'match',useTicket:true});
    assert.equal(queued.waiting,true);assert.equal(queued.swap,true);
    await db.query("UPDATE item_lots SET expires=now()-interval '1 minute' WHERE actor=$1",[actor]);
    await Promise.all([db.transaction(tx=>expireStock(tx)),read()]);
    const after=await state(db,actor);
    assert.equal(after.waiting,false);assert.equal(after.swap,false);
    assert.equal(after.bag['tea-cup'],2);assert.equal(after.bag['counter-day'],undefined);
    assert.deepEqual([after.shorttickets,after.teamtickets],[0,0]);
    assert.equal((await report(db)).audit.unmatched,0);
  });
});
