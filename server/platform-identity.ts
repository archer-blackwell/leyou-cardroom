import {createHash} from 'node:crypto';
import type {Transaction} from '@electric-sql/pglite';
import type {AgeProfile} from './access.ts';
import {requireCurrentSession} from './player-session.ts';
import {exchangeCode} from './wechat-login.ts';

type Channel='wechat'|'qq'|'douyin';
export type VerifiedPlayer={channel:Channel;openId:string;age?:AgeProfile;subject?:string};
const failure=(status:number,message:string)=>Object.assign(Error(message),{status});
const valid=(s:unknown):s is string=>typeof s==='string'&&s.length>0&&s.length<=256&&!/\s/.test(s);
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');

// The optional identity service authenticates the platform and vouches for pre-linked accounts.
// Browser input, nicknames, phone numbers and WeChat unionId never establish a binding.
export async function authenticate(input:unknown):Promise<VerifiedPlayer>{
  const {code,channel='wechat'}=(input??{}) as {code?:unknown;channel?:unknown};
  if(!valid(code)||channel!=='wechat'&&channel!=='douyin'&&channel!=='qq')throw failure(422,'请重新取得平台登录凭证');
  const openId=channel==='wechat'?await exchangeCode({code}):undefined;
  const url=process.env.LEYOU_IDENTITY_URL,key=process.env.LEYOU_IDENTITY_KEY;
  if(!url&&!key&&openId)return {channel:'wechat',openId};
  const endpoint=url&&URL.canParse(url)?new URL(url):null;
  if(!endpoint||!key||endpoint.username||endpoint.password||
    !(endpoint.protocol==='https:'||endpoint.protocol==='http:'&&endpoint.hostname==='127.0.0.1'&&endpoint.port))
    throw failure(503,'平台核验服务尚未开放');
  let response:Response;
  try{
    response=await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({game:'leyou-cardroom',channel,...(openId?{openId}:{code})})});
  }catch{throw failure(503,'平台核验暂时不可用');}
  const r=await response.json().catch(()=>null);
  if(!response.ok||r?.game!=='leyou-cardroom'||r.channel!==channel||!valid(r.openId)||(openId&&r.openId!==openId)
    ||!['adult','teen','child','unverified'].includes(r.ageProfile)
    ||r.subject!==undefined&&(!valid(r.subject)||r.bindingVerified!==true)){
    throw failure(502,'未能核实平台身份，请稍后重试');
  }
  return {channel,openId:r.openId,age:r.ageProfile,subject:r.subject};
}

export const linkSchema=`
CREATE TABLE IF NOT EXISTS platform_links (
  platform_id text PRIMARY KEY, actor text NOT NULL REFERENCES accounts, channel text NOT NULL,
  UNIQUE(actor,channel));
CREATE TABLE IF NOT EXISTS account_subjects (
  subject text PRIMARY KEY, actor text UNIQUE NOT NULL REFERENCES accounts);`;

export async function resolvePlayer(tx:Transaction,p:VerifiedPlayer,existing?:{actor:string;access:string}){
  const platformId=(p.channel==='wechat'?'wx:':'pf:')+hash('leyou-cardroom/'+p.channel+'/'+p.openId);
  const subject=p.subject?hash('leyou-cardroom/subject/'+p.subject):null;
  const {rows:[link]}=await tx.query<{actor:string}>('SELECT actor FROM platform_links WHERE platform_id=$1',[platformId]);
  const {rows:[owner]}=await tx.query<{actor:string}>('SELECT actor FROM account_subjects WHERE subject=$1',[subject]);
  const actor=link?.actor??owner?.actor??platformId;
  const {rows:[record]}=await tx.query<{subject:string;channel:string;banned:boolean;busy:boolean}>(`
    SELECT s.subject,a.channel,a.banned,a.waiting OR EXISTS(SELECT 1 FROM rooms WHERE id=a.room AND finished IS NULL)
      OR EXISTS(SELECT 1 FROM guests WHERE actor=a.id) AS busy
    FROM accounts a LEFT JOIN account_subjects s ON s.actor=a.id WHERE a.id=$1 FOR UPDATE OF a`,[actor]);
  if(record?.banned)throw failure(403,'账号已封禁，请联系客服');
  if(existing){
    await requireCurrentSession(tx,actor,existing.access);
    if(actor!==existing.actor||p.channel!==record?.channel||(!link&&actor!==platformId))
      throw failure(401,'请重新登录');
  }
  if(record?.channel!==p.channel&&record?.busy)throw failure(409,'请先在原平台结束匹配或对局');
  // Never merge a previously funded account, or replace an existing platform link.
  if((owner&&owner.actor!==actor)||(record?.subject&&record.subject!==subject)
    ||(!link&&actor!==platformId&&(await tx.query(`SELECT 1 FROM accounts WHERE id=$1
      UNION ALL SELECT 1 FROM platform_links WHERE actor=$2 AND channel=$3`,[platformId,actor,p.channel])).rows.length)){
    throw failure(409,'账号关联有冲突，请联系茶馆客服');
  }
  const added=await tx.query(`INSERT INTO accounts(id,coins,points,ageprofile,channel,needs_region)
    VALUES($1,0,0,$2,$3,true) ON CONFLICT(id) DO NOTHING RETURNING id`,[actor,p.age??'unverified',p.channel]);
  if(!link)await tx.query('INSERT INTO platform_links(platform_id,actor,channel) VALUES($1,$2,$3)',[platformId,actor,p.channel]);
  if(subject&&!owner)await tx.query('INSERT INTO account_subjects(subject,actor) VALUES($1,$2)',[subject,actor]);
  if(record)await tx.query(`UPDATE accounts SET channel=$1,ageprofile=$2,
    waiting=CASE WHEN $2 IS DISTINCT FROM ageprofile THEN false ELSE waiting END WHERE id=$3`,[p.channel,p.age??'unverified',actor]);
  return {actor,created:added.rows.length>0};
}
