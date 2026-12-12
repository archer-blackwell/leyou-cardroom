import test from 'node:test';
import assert from 'node:assert/strict';
import {database,login,identity,state,command} from '../server/room.ts';
import {editPopup,popupQueue,receiveMail,attachments} from '../server/hall-content.ts';

test('首页预置保护、渠道、商业频控、未签到和并发领取',async t=>{
 const db=await database();t.after(()=>db.close());const id=identity(await login(db)),other=identity(await login(db,'player','qq'));
 const list=(actor:string,launch:string)=>db.transaction(tx=>popupQueue(tx,actor,launch)) as Promise<any[]>;
 const ack=(actor:string,launch:string,p:string)=>db.transaction(tx=>popupQueue(tx,actor,launch,p)) as Promise<any>;
 const apply=(v:any)=>db.transaction(tx=>editPopup(tx,v));
 assert.deepEqual((await list(id,'launch001')).map(p=>p.id),['first','signin']);
 await assert.rejects(apply({action:'deletePopup',id:'first'}),/系统基础弹窗不可删除，仅可停用/);
 await assert.rejects(apply({action:'popup',id:'signin',enabled:true,target:'shop'}),/仅可启用或停用/);
 await apply({action:'popup',id:'spring',enabled:true,name:'春日茶礼',channel:'wechat',frequency:'login',priority:200,target:'shop',starts:'2020-01-01',ends:'2099-01-01'});
 assert.deepEqual((await list(id,'launch001')).map(p=>p.id),['spring','first','signin']);
 assert.deepEqual((await list(other,'launch002')).map(p=>p.id),['first','signin']);
 assert.equal((await ack(id,'launch001','signin')).shown,false);
 const claims=await Promise.all([ack(id,'launch001','spring'),ack(id,'launch001','spring')]);assert.equal(claims.filter(c=>c.shown).length,1);
 await ack(id,'launch001','first');await ack(id,'launch001','signin');
 assert.deepEqual((await list(id,'launch003')).map(p=>p.id),['spring','signin']);
 await command(db,id,'clock-in',{kind:'signin'});assert.deepEqual((await list(id,'launch003')).map(p=>p.id),['spring']);
 await apply({action:'popup',id:'first',enabled:false});assert.deepEqual((await list(other,'launch002')).map(p=>p.id),['signin']);
 await apply({action:'deletePopup',id:'spring'});assert.deepEqual(await list(id,'launch004'),[]);
 assert.throws(()=>attachments([{type:'coins',qty:1}],false),/工单/);
 await apply({action:'popup',id:'newtea',enabled:true,name:'新茶友',channel:'qq',frequency:'new',priority:2,target:'shop',starts:'2020-01-01',ends:'2099-01-01'});
 assert.deepEqual((await list(other,'launch002')).map(p=>p.id),['newtea','signin']);
 assert.equal((await ack(other,'launch002','newtea')).shown,true);
 assert.deepEqual((await list(other,'launch005')).map(p=>p.id),['signin']);
 await apply({action:'popup',id:'signin',enabled:false});assert.deepEqual(await list(other,'launch005'),[]);
 await apply({action:'popup',id:'signin',enabled:true});assert.deepEqual((await list(other,'launch005')).map(p=>p.id),['signin']);
 const before=await state(db,id);
 await db.query("INSERT INTO player_mail(id,actor,title,body,coins,attachments,expires) VALUES('one',$1,'茶礼','落款',0,$2,now()+interval '1 day'),('old',$1,'已到期','',1,'[]',now()-interval '1 hour'),('notice',$1,'通知','',0,'[]',null)",[id,JSON.stringify([{type:'points',qty:3},{type:'invite',qty:1}])]);
 const receive=(actor:string,key:string,mode:'all'|'one'|'read')=>db.transaction(tx=>receiveMail(tx,actor,key,mode));
 await assert.rejects(receive(other,'one','one'),/找不到/);await assert.rejects(receive(id,'old','one'),/过期/);
 await receive(id,'one','read');assert.equal((await state(db,id)).mail.find(m=>m.id==='one').read,true);
 const receipts=await Promise.all([receive(id,'','all'),receive(id,'one','one')]);
 assert.deepEqual(receipts.flatMap(r=>r.awarded),[{type:'points',qty:3},{type:'invite',qty:1}]);
 assert.deepEqual((await receive(id,'one','one')).awarded,[]);
 const after=await state(db,id);assert.equal(after.points,before.points+3);assert.equal(after.bag.invite,1);assert.equal(after.mail.find(m=>m.id==='one').claimed,true);assert.equal(after.mail.find(m=>m.id==='notice').claimed,false);
});

test('重叠活动按优先级和 ID 串行确认，批量领信资金不足整批回滚',async t=>{
 const db=await database();t.after(()=>db.close());const id=identity(await login(db));
 for(const [key,priority] of [['spring',60],['rain',60],['garden',30]] as const){
   await db.transaction(tx=>editPopup(tx,{action:'popup',id:key,enabled:true,name:'茶会',channel:'wechat',
     frequency:'login',priority,target:'shop',starts:'2020-01-01',ends:'2099-01-01'}));
 }
 const show=(key:string)=>db.transaction(tx=>popupQueue(tx,id,'launch321',key)) as Promise<any>;
 assert.equal((await show('spring')).shown,false);
 for(const key of ['first','rain','spring','garden','signin']){
   assert.equal((await show(key)).shown,true);
   assert.equal((await show(key)).shown,false);
 }
 await db.query(`INSERT INTO player_mail(id,actor,title,body,coins,attachments)
   VALUES('gift-a',$1,'茶礼','春',0,'[{"type":"points","qty":9}]'),('gift-b',$1,'茶礼','夏',2,'[]')`,[id]);
 await db.query('UPDATE fund SET coins=1 WHERE id=1');
 const claim=()=>db.transaction(tx=>receiveMail(tx,id,'','all'));
 const before=await state(db,id);
 await assert.rejects(claim(),/补给暂未到账/);
 const after=await state(db,id);
 assert.deepEqual([after.points,after.coins,after.mailbox],[before.points,before.coins,before.mailbox]);
 assert.equal((await db.query("SELECT 1 FROM ledger WHERE actor=$1 AND kind='mail'",[id])).rows.length,0);
 await db.query('UPDATE fund SET coins=2 WHERE id=1');
 assert.deepEqual((await claim()).awarded,[{type:'points',qty:9},{type:'coins',qty:2}]);
 assert.deepEqual((await claim()).awarded,[]);
});
