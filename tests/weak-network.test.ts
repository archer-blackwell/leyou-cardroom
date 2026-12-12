import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {randomUUID} from 'node:crypto';

test('HTTP 弱网代理延迟双向传输、丢失已提交响应，重连玩家和长轮询旁观者恢复同一手牌局', {timeout:45000}, async t=>{
  await mkdir('.local',{recursive:true});
  const cwd=await mkdtemp(resolve('.local','wan-'));
  const child=spawn(process.execPath,[resolve('server/local.ts')],{cwd,env:{...process.env,LEYOU_LOCAL_PORT:'0'},windowsHide:true,stdio:['ignore','pipe','pipe']});
  const exited=once(child,'exit');
  t.after(async()=>{child.kill();await exited;await rm(cwd,{recursive:true,force:true,maxRetries:5,retryDelay:150});});
  const upstream=await new Promise<string>((ok,fail)=>{
    child.once('error',fail);
    child.once('exit',code=>fail(Error('服务退出 '+code)));
    child.stdout.on('data',chunk=>{const match=/http:\/\/127\.0\.0\.1:\d+/.exec(String(chunk));if(match)ok(match[0]);});
  });
  let drop=false;
  const proxy=createServer(async(req,res)=>{
    try{
      const chunks=[];for await(const c of req)chunks.push(c);
      await delay(180);
      const response=await fetch(upstream+req.url,{method:req.method,
        headers:{authorization:req.headers.authorization||'','content-type':'application/json'},
        body:req.method==='POST'?Buffer.concat(chunks):undefined});
      const body=await response.text();
      if(drop&&req.url==='/command'){drop=false;res.destroy();return;}
      await delay(240);res.writeHead(response.status,{'content-type':'application/json'});res.end(body);
    }catch{res.destroy();}
  });
  proxy.listen(0,'127.0.0.1');await once(proxy,'listening');t.after(()=>{proxy.closeAllConnections();proxy.close();});
  const address=proxy.address();assert.ok(address&&typeof address==='object');
  const origin='http://127.0.0.1:'+address.port;
  async function call(token:string,path:string,payload?:unknown){
    const reply=await fetch(origin+path,{method:payload===undefined?'GET':'POST',
      headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:payload===undefined?undefined:JSON.stringify(payload)});
    const value=await reply.json();assert.ok(reply.ok,value.error);return value;
  }
  const tokens=await Promise.all([0,1,2].map(async()=>(await call('','/login',{})).token));
  await Promise.all(tokens.map((token,i)=>call(token,'/command',{key:randomUUID(),cmd:{kind:'profile',name:'听雨'+i,avatar:'guest0',region:'山东',gender:'保密'}})));
  for(const token of tokens)await call(token,'/command',{key:randomUUID(),cmd:{kind:'match'}});
  const members=await Promise.all(tokens.map(token=>call(token,'/state')));
  const turn=members.findIndex(v=>v.table.seat===v.table.turn), table=members[turn].table;
  const play=(cmd:object,key=randomUUID())=>call(tokens[turn],'/command',{key,cmd});
  const landlord=(await play({kind:'move',room:table.id,version:table.version,action:{kind:'bid',value:3}})).table;
  const other=tokens[(turn+1)%3],query='/state?room='+table.id+'&version='+landlord.version+'&presence=000&phrase=';
  const watching=call(other,query);
  const cmd={kind:'move',room:table.id,version:landlord.version,action:landlord.hint};
  const key=randomUUID();drop=true;await assert.rejects(play(cmd,key));
  const observed=(await watching).table;
  assert.equal(observed.version,landlord.version+1);
  await delay(650);
  const replay=(await play(cmd,key)).table;
  const restored=(await call(tokens[turn],'/state')).table;
  assert.deepEqual(replay.hand,restored.hand);assert.equal(restored.version,observed.version);
  assert.deepEqual(observed.events,restored.events);assert.deepEqual(observed.counts,restored.counts);
  assert.equal(observed.turn,restored.turn);assert.equal(observed.turnDeadline,restored.turnDeadline);
  assert.equal(restored.events.filter((e:any)=>e.kind==='play').length,1);
  await play({kind:'leave',room:table.id});
  const history=await call(tokens[turn],'/hall/history',{page:0});
  assert.equal(history.rows[0].id,table.id);assert.equal(history.rows[0].status,'left');
  assert.equal(history.rows[0].netCoins,null);assert.equal(history.hasMore,false);
  assert.deepEqual((await call(other,'/hall/history',{page:0})).rows,[]);
});
