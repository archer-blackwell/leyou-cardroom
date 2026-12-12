import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';

test('正式微信登录按微信身份恢复同一存档，拒绝模拟凭据和奖励', {timeout:45000},async t=>{
  let exchangeCalls=0;
  const exchange=createServer(async(req,res)=>{
    const chunks=[];for await(const c of req)chunks.push(c);
    assert.equal(req.url,'/internal/wechat/leyou-cardroom');
    const {code}=JSON.parse(Buffer.concat(chunks).toString());
    exchangeCalls++;
    if(code==='missing'){res.writeHead(503);res.end('{}');return;}
    if(code==='expired'){res.writeHead(401);res.end('{}');return;}
    res.end(JSON.stringify({openId:code==='other'?'second-test-account':'first-test-account'}));
  });
  exchange.listen(0,'127.0.0.1');await once(exchange,'listening');
  t.after(()=>{exchange.closeAllConnections();exchange.close();});
  const address=exchange.address();assert.ok(address&&typeof address==='object');
  const cwd=await mkdtemp(join(tmpdir(),'leyou-wechat-'));
  const child=spawn(process.execPath,[resolve('server/local.ts')],{cwd,windowsHide:true,stdio:['ignore','pipe','pipe'],
    env:{...process.env,LEYOU_IDENTITY_URL:'',LEYOU_IDENTITY_KEY:'',LEYOU_LOCAL_DB:join(cwd,'db'),OPS_CENTRAL:'1',OPS_PORT:String(address.port),LEYOU_LOCAL_PORT:'0',LEYOU_TEST_PROFILE:'adult'}});
  const exited=once(child,'exit');
  t.after(async()=>{if(child.exitCode===null)child.kill();await exited;await rm(cwd,{recursive:true,force:true,maxRetries:5,retryDelay:150});});
  const base=await new Promise<string>((ok,fail)=>{
    child.once('exit',()=>fail(Error('启动失败')));
    child.stdout.on('data',buf=>{const url=String(buf).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];if(url)ok(url);});
  });
  async function api(path:string,body?:object,token=''){
    const r=await fetch(base+path,{method:body===undefined?'GET':'POST',body:JSON.stringify(body),
      headers:{Origin:'https://servicewechat.com',Authorization:'Bearer '+token,'Content-Type':'application/json'}});
    return {status:r.status,data:await r.json()};
  }
  assert.equal((await api('/login',{device:randomUUID(),openId:'first-test-account'})).status,422);
  assert.equal(exchangeCalls,0);
  assert.equal((await api('/login',{code:'missing'})).status,503);
  assert.equal((await api('/login',{code:'expired'})).status,401);
  const a=(await api('/login',{code:'first'})).data.token;assert.ok(a);
  const act=(cmd:object,token:string)=>api('/command',{cmd,key:randomUUID()},token);
  const original=(await api('/state',undefined,a)).data;
  assert.equal(original.profile.verified,false);assert.equal(original.profile.localPreview,false);
  assert.equal(original.economy.adEnabled,false);
  assert.equal((await act({kind:'gift'},a)).data.error,'充值暂未开放');
  assert.equal((await act({kind:'adStart'},a)).data.error,'视频补给暂未开放');
  assert.equal((await act({kind:'profile',gender:'保密',avatar:'guest2',region:'山东',name:'测试茶友'},a)).status,200);
  assert.equal((await act({kind:'practice'},a)).data.error,'请先完成实名认证');
  assert.equal((await api('/session/device',{},a)).status,404);
  assert.equal((await api('/session/verify',{code:'first'},a)).status,503);
  assert.equal((await api('/login',{code:'first',channel:'qq'})).status,503);
  assert.equal((await api('/state',undefined,a)).data.profile.verified,false);
  const b=(await api('/login',{code:'fresh'})).data.token;
  assert.notEqual(a,b);assert.equal((await api('/state',undefined,a)).status,401);
  const saved=(await api('/state',undefined,b)).data;
  assert.equal(saved.profile.number,original.profile.number);assert.equal(saved.profile.name,'测试茶友');
  assert.equal(saved.coins,original.coins);
  const c=(await api('/login',{code:'other'})).data.token;
  assert.notEqual((await api('/state',undefined,c)).data.profile.number,saved.profile.number);
  assert.equal((await api('/session/logout',{},b)).status,200);
  assert.equal((await api('/state',undefined,b)).status,401);
});
