import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {command,database,identity,platformSession} from '../server/room.ts';
import {playerIdentity} from '../server/player-session.ts';

test('统一身份模式只采信认证服务，实名复核与跨端重登保持一个账本', {timeout:60000},async t=>{
  const secret=randomUUID();
  let verified=false;
  const provider=createServer(async(req,res)=>{
    const chunks=[];for await(const c of req)chunks.push(c);
    const {code,channel,openId}=JSON.parse(Buffer.concat(chunks).toString());
    if(req.url==='/internal/wechat/leyou-cardroom'){
      res.end(JSON.stringify({openId:code==='other'?'unrelated':'linked'}));return;
    }
    if(req.url!=='/verify'||req.headers.authorization!=='Bearer '+secret){res.writeHead(403);res.end('{}');return;}
    const id=channel==='wechat'?openId:code;
    res.end(JSON.stringify({game:'leyou-cardroom',channel,openId:id,ageProfile:verified?'adult':'unverified',
      ...(id==='unrelated'?{}:{subject:'test-principal',bindingVerified:id!=='unsigned'})}));
  });
  provider.listen(0,'127.0.0.1');await once(provider,'listening');
  t.after(()=>{provider.closeAllConnections();provider.close();});
  const addr=provider.address();assert.ok(addr&&typeof addr==='object');
  const cwd=await mkdtemp(join(tmpdir(),'leyou-linked-'));
  const child=spawn(process.execPath,[resolve('server/local.ts')],{cwd,windowsHide:true,stdio:['ignore','pipe','pipe'],
    env:{...process.env,OPS_CENTRAL:'1',NODE_ENV:'production',OPS_PORT:String(addr.port),LEYOU_LOCAL_PORT:'0',
      LEYOU_LOCAL_DB:join(cwd,'sandbox'),LEYOU_IDENTITY_URL:'http://127.0.0.1:'+addr.port+'/verify',LEYOU_IDENTITY_KEY:secret}});
  const exited=once(child,'exit');
  t.after(async()=>{if(child.exitCode===null)child.kill();await exited;await rm(cwd,{recursive:true,force:true,maxRetries:5,retryDelay:150});});
  const base=await new Promise<string>((ok,fail)=>{
    child.once('exit',()=>fail(Error('启动失败')));
    child.stdout.on('data',buf=>{const url=String(buf).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];if(url)ok(url);});
  });
  async function api(path:string,body?:object,token='',status=200){
    const r=await fetch(base+path,{method:body?'POST':'GET',body:JSON.stringify(body),
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}});
    const data=await r.json();assert.equal(r.status,status,path+' '+(data.error??''));return data;
  }
  const action=(token:string,cmd:object,status=200)=>api('/command',{key:randomUUID(),cmd},token,status);
  const a=(await api('/login',{code:'first',ageProfile:'adult',verified:true})).token;
  assert.equal((await api('/state',undefined,a)).profile.verified,false);
  await action(a,{kind:'profile',gender:'保密',avatar:'guest2',region:'山东',name:'同源茶友'});
  assert.equal((await action(a,{kind:'practice'},400)).error,'请先完成实名认证');
  await api('/session/verify',{code:'other'},a,401);
  assert.equal((await api('/session/verify',{code:'first',ageProfile:'adult'},a)).profile.verified,false);
  verified=true;
  const valid=await api('/session/verify',{code:'verified'},a);
  assert.equal(valid.profile.verified,true);
  const table=await action(a,{kind:'practice'});assert.ok(table.table.id);
  await api('/login',{channel:'qq',code:'linked'},'',409);
  await action(a,{kind:'leave',room:table.table.id});
  const levels={master:72,music:50,sound:0,voice:64,muted:false};
  await action(a,{kind:'audio',music:false,sound:true,voice:true,levels});
  const saved=await action(a,{kind:'signin'});
  assert.ok(saved.points>valid.points);
  await api('/login',{channel:'douyin',code:'unsigned'},'',502);
  await api('/login',{channel:'invalid',code:'linked'},'',422);
  let token=a;
  for(const channel of ['qq','douyin','wechat']){
    const next=(await api('/login',{channel,code:'linked'})).token;
    await api('/state',undefined,token,401);token=next;
    const s=await api('/state',undefined,token);
    assert.equal(s.profile.number,valid.profile.number);assert.equal(s.profile.name,'同源茶友');
    assert.deepEqual([s.points,s.coins,s.bag],[saved.points,saved.coins,saved.bag]);
    assert.ok(s.signin.signedToday);assert.deepEqual(s.levels,levels);assert.equal(s.music,false);
  }
});

test('旧微信存档可补关联，已有余额的不同账号拒绝合并，无绑定的相同标识按渠道隔离',async t=>{
  const db=await database();t.after(()=>db.close());
  const openId='existing',actor='wx:'+identity('leyou-cardroom/wechat/'+openId);
  await db.query("INSERT INTO accounts(id,coins,points,channel) VALUES($1,11,72,'wechat')",[actor]);
  const wx={openId,channel:'wechat',age:'adult'} as const;
  const q={openId,channel:'qq',age:'adult'} as const;
  const old=await platformSession(db,wx),other=await platformSession(db,q);
  assert.equal(await playerIdentity(db,old),actor);
  assert.notEqual(await playerIdentity(db,other),actor);
  await platformSession(db,{...wx,subject:'confirmed'});
  await assert.rejects(platformSession(db,{...q,subject:'confirmed'}),/冲突/);
  await assert.rejects(platformSession(db,{...wx,subject:'changed'}),/冲突/);
  await assert.rejects(platformSession(db,wx),/冲突/);
  await assert.rejects(command(db,actor,'stale-token',{kind:'signin'},{},identity(old)),/重新登录/);
  const {rows}=await db.query("SELECT coins,points FROM accounts WHERE id=$1",[actor]);
  assert.deepEqual(rows,[{coins:11,points:72}]);
});
