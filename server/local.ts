import {requireCurrentSession,playerIdentity,prepareLogout,resumePlayer,revokePlayer} from './player-session.ts';
import {playerHistory} from './player-history.ts';
import {openStorePath} from './local-store.ts';
import {accountEconomy,perksFor} from './economy.ts';
import {popupQueue,receiveMail,mailList,mailboxState,syncLetters} from './hall-content.ts';
import {avatarRequest} from './avatars.ts';
import { createServer } from 'node:http';
import { mkdir,writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import {localStaff,serveAdmin} from './admin-http.ts';
import { report } from './report.ts';
import { command, database, login, state, watchState, tickTurns,platformSession,identity } from './room.ts';
import {authenticate,resolvePlayer} from './platform-identity.ts';

await mkdir('.local',{recursive:true});
const store=await openStorePath();
const db=await database(store.path).catch(async e=>{await store.unlock();throw e;});
const staff=await localStaff(db);
const reportKey=randomUUID(),controlKey=randomUUID(),run=randomUUID();
const central=process.env.OPS_CENTRAL==='1';
const server = createServer(async (req,res) => {
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','no-store');
  let eventKind='system',eventUid:string|null=null;
  try {
    const origin=req.headers.origin;
    const allowedOrigin=!origin||(central?origin===process.env.OPS_ORIGIN||origin==='https://servicewechat.com':/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
    if(req.headers.host!=='127.0.0.1:'+req.socket.localPort||!allowedOrigin)
      throw Object.assign(Error('请求来源无效'),{status:403});
    if (req.headers.origin) {
      res.setHeader('Vary','Origin');
      res.setHeader('Access-Control-Allow-Origin',req.headers.origin);
      res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
    }
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    if(central&&(req.url==='/session/device'||req.url?.startsWith('/local-'))){
      res.writeHead(404);res.end('{}');return;
    }
    const poster=/^\/poster\/([a-z0-9-]{1,80})(?:\?v=\d+)?$/.exec(req.url||'');
    if(poster&&req.method==='GET'){
      const row=(await db.query<any>('SELECT cover,mime FROM hall_popups WHERE id=$1 AND cover IS NOT NULL AND enabled',[poster[1]])).rows[0];
      if(!row){res.writeHead(404);res.end();return;}
      res.setHeader('Content-Type',row.mime);res.setHeader('X-Content-Type-Options','nosniff');res.end(Buffer.from(row.cover));return;
    }
    if(req.url?.startsWith('/avatar')&&await avatarRequest(db,req,res))return;
    if(await serveAdmin(req,res,db,staff))return;
    if(req.method==='GET'&&req.url==='/health'){
      const ready=await db.query('SELECT 1').then(()=>true,()=>false);
      res.statusCode=ready?200:503;
      res.end(JSON.stringify({alive:true,ready}));return;
    }
    if(req.method==='GET'&&req.url==='/local-report'){
      if(req.headers.origin||req.headers.authorization!=='Bearer '+reportKey){res.writeHead(403);res.end('{}');return;}
      res.end(JSON.stringify(await report(db)));return;
    }
    if(req.method==='POST'&&req.url==='/local-stop'){
      if(req.headers.origin||req.headers.authorization!=='Bearer '+controlKey){res.writeHead(403);res.end('{}');return;}
      res.writeHead(202);res.end(JSON.stringify({run}));void stop();return;
    }
    if (req.method === 'POST' && req.url === '/login') {
      let raw='';for await(const c of req){raw+=c;if(raw.length>1024)throw Error('请求过大');}
      const input=raw?JSON.parse(raw):{};
      const token=central?await platformSession(db,await authenticate(input)):
        input.device===undefined?await login(db,'player',input.channel??'wechat',true):await resumePlayer(db,input.device);
      res.end(JSON.stringify({token}));return;
    }
    const token = /^Bearer ([a-f0-9-]{36})$/i.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw Error('请重新登录');
    const id=await playerIdentity(db,token);
    if(central&&req.method==='POST'&&req.url==='/session/verify'){
      let raw='';for await(const c of req){raw+=c;if(raw.length>1024)throw Error('请求过大');}
      const proof=await authenticate(JSON.parse(raw));
      if(!proof.age)throw Object.assign(Error('平台尚未提供实名结果'),{status:503});
      await db.transaction(tx=>resolvePlayer(tx,proof,{actor:id,access:identity(token)}));
      res.end(JSON.stringify(await state(db,id)));return;
    }
    if(req.method==='POST'&&req.url==='/session/device'){
      res.end(JSON.stringify({device:await prepareLogout(db,id,token)}));return;
    }
    if(req.method==='POST'&&req.url==='/session/logout'){
      await revokePlayer(db,id,token);res.end('{}');return;
    }
    if(req.method==='POST'&&['/hall/queue','/hall/present','/hall/mail','/hall/letters','/hall/history','/hall/unread','/hall/support','/hall/event'].includes(req.url||'')){
      let raw='';for await(const c of req){raw+=c;if(raw.length>1000)throw Error('内容过长');}const v=JSON.parse(raw);
      const result=await db.transaction(async tx=>{
        if(central)await requireCurrentSession(tx,id,identity(token));
        const owner=(await tx.query<{channel:string}>('SELECT channel FROM accounts WHERE id=$1 AND NOT banned FOR UPDATE',[id])).rows[0];
        if(!owner)throw Error('请重新登录');
        if(req.url==='/hall/event'){
          if(!['gap','gap-ad','gap-shop','gap-practice','hall-enter'].includes(v.kind)||!/^[-a-z0-9]{8,80}$/.test(v.key))throw Error('记录无效');
          await tx.query('INSERT INTO ops_events(id,actor,kind) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id+v.key,id,v.kind]);return {};
        }
        if(req.url==='/hall/support'){
          const standard=v.channel==='standard';
          if(!standard&&!(await perksFor(tx,id,await accountEconomy(tx,id))).vip)throw Error('专属客服尚未解锁');
          if(typeof v.body!=='string'||!v.body.trim()||v.body.length>300||!/^[-a-z0-9]{8,80}$/.test(v.key))throw Error('请填写三百字以内的问题');
          await tx.query("INSERT INTO service_notes(id,actor,author,body) VALUES($1,$2,$4,$3) ON CONFLICT DO NOTHING",[id+v.key,id,v.body.trim(),standard?'玩家':'VIP 玩家']);return {};
        }
        if(req.url==='/hall/unread'){await syncLetters(tx,id,owner.channel);return mailboxState(tx,id);}
        if(req.url==='/hall/history')return playerHistory(tx,id,v.page??0);
        if(req.url==='/hall/letters'){
          if(!Number.isInteger(v.page)||v.page<0||v.page>100000)throw Error('页码无效');
          return {mail:await mailList(tx,id,owner.channel,v.page),mailbox:await mailboxState(tx,id)};
        }
        if(req.url==='/hall/mail'){
          if(!['all','read','one'].includes(v.mode))throw Error('操作无效');
          return receiveMail(tx,id,String(v.mail||''),v.mode);
        }
        return popupQueue(tx,id,v.launch,req.url==='/hall/present'?String(v.id):undefined);
      });res.end(JSON.stringify(result));return;
    }
    if (req.method === 'POST' && req.url === '/command') {
      let raw = '';
      for await (const chunk of req) { raw += chunk; if (raw.length>4096) throw Error('请求过大'); }
      const {key,cmd} = JSON.parse(raw);
      eventKind=cmd?.kind==='ad'||cmd?.kind==='adStart'?'ad':cmd?.kind==='move'?'settlement':cmd?.kind==='gift'||cmd?.kind==='profile'?'identity':'system';
      eventUid=(await db.query<{uid:string}>("SELECT upper(substr(encode(sha256(convert_to('tea-public:'||id,'UTF8')),'hex'),1,9)) uid FROM accounts WHERE id=$1",[id])).rows[0]?.uid??null;
      const context=cmd?.kind==='adStart'?{ipTag:staff.tag(req.socket.remoteAddress),deviceTag:staff.tag(cmd.device)}:{};
      if(cmd?.kind==='adStart')delete cmd.device;
      res.end(JSON.stringify(await command(db,id,key,cmd,context,central?identity(token):undefined))); return;
    } else if(req.method==='GET'&&req.url?.startsWith('/state?')){
      const query=new URL(req.url,'http://localhost').searchParams;
      res.end(JSON.stringify(await watchState(db,id,query)));return;
    } else if (req.method !== 'GET' || req.url !== '/state') { res.writeHead(404); res.end('{}'); return; }
    res.end(JSON.stringify(await state(db,id)));
  } catch (e) {
    if(eventUid){
      const detail=e instanceof Error&&/^[\u3400-\u9fff0-9，。 ·]{1,100}$/u.test(e.message)?e.message:'请求未完成';
      await db.query('INSERT INTO runtime_log(category,uid,summary) VALUES($1,$2,$3)',[eventKind,eventUid,detail]).catch(()=>{});
    }
    const message=e instanceof Error?e.message:'请求失败';
    res.writeHead((e as {status?:number})?.status??(central&&message==='请重新登录'?401:400));res.end(JSON.stringify({error:message}));
  }
});
const port=Number(process.env.LEYOU_LOCAL_PORT??4178);
const addr=await new Promise<number>((ok,fail)=>{
  server.once('error',fail);
  server.listen(port,'127.0.0.1',()=>{
    server.off('error',fail);const a=server.address();
    if(a&&typeof a==='object')ok(a.port);else fail(Error('监听失败'));
  });
}).catch(async e=>{await db.close();await store.unlock();throw e;});
await writeFile(addr===4178?'.local/report.key':'.local/report-'+addr+'.key',reportKey,{mode:0o600});
await writeFile('.local/control-'+addr+'.key',controlKey,{mode:0o600});
console.log('乐悠棋牌室本地联调 http://127.0.0.1:'+addr);
let tick:Promise<unknown>|undefined,stopping=false;
const timer=setInterval(()=>{
  if(!tick)tick=tickTurns(db).catch(error=>console.error('牌局计时更新失败',error)).finally(()=>{tick=undefined;});
},250);timer.unref();

async function stop(){
  if(stopping)return;stopping=true;clearInterval(timer);
  try{
    await new Promise<void>((ok,fail)=>server.close(e=>e?fail(e):ok()));
    await tick;await db.exec('CHECKPOINT');await db.close();await store.unlock();
    await writeFile('.local/stopped-'+addr+'.json',JSON.stringify({run,at:new Date()}));
  }catch(e){console.error('本地资料库未能正常关闭',e);process.exitCode=1;}
}
process.once('SIGINT',()=>void stop());process.once('SIGTERM',()=>void stop());
