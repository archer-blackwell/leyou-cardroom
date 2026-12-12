import {accountEconomy,extendAdFree,giveItem} from './economy.ts';
import type {Transaction} from '@electric-sql/pglite';
import {randomUUID} from 'node:crypto';

export const hallSchema=`
ALTER TABLE ad_views ADD COLUMN IF NOT EXISTS mock_seconds int NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS hall_popups(id text PRIMARY KEY,name text NOT NULL,target text NOT NULL,frequency text NOT NULL,priority int NOT NULL,enabled boolean NOT NULL DEFAULT true,channel text NOT NULL DEFAULT 'all',starts timestamptz,ends timestamptz,cover bytea,mime text);
ALTER TABLE hall_popups ADD COLUMN IF NOT EXISTS cover_version int NOT NULL DEFAULT 1;
ALTER TABLE hall_popups ADD COLUMN IF NOT EXISTS cover_aspect real;
INSERT INTO hall_popups(id,name,target,frequency,priority) VALUES ('first','首充引导弹窗','recharge','daily',100),('signin','每日签到弹窗','signin','daily',0) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS popup_views(actor text REFERENCES accounts,id text REFERENCES hall_popups ON DELETE CASCADE,bucket text,PRIMARY KEY(actor,id,bucket));
CREATE TABLE IF NOT EXISTS hall_launches(actor text PRIMARY KEY REFERENCES accounts,launch text NOT NULL);
ALTER TABLE player_mail ADD COLUMN IF NOT EXISTS manual_coins boolean NOT NULL DEFAULT false;
ALTER TABLE player_mail ADD COLUMN IF NOT EXISTS sender text NOT NULL DEFAULT '乐悠茶馆';
ALTER TABLE player_mail ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]';
ALTER TABLE player_mail ADD COLUMN IF NOT EXISTS expires timestamptz;
ALTER TABLE player_mail ADD COLUMN IF NOT EXISTS opened timestamptz;
CREATE INDEX IF NOT EXISTS mailbox_recent ON player_mail(actor,created DESC,id DESC);
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]';
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS sender text NOT NULL DEFAULT '乐悠茶馆';
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS valid_days int NOT NULL DEFAULT 7;
ALTER TABLE ledger ADD COLUMN IF NOT EXISTS recorded_at timestamptz;
ALTER TABLE ledger ALTER COLUMN recorded_at SET DEFAULT now();
CREATE TABLE IF NOT EXISTS match_samples(room text PRIMARY KEY REFERENCES rooms,queued_at timestamptz NOT NULL,started timestamptz NOT NULL,ai boolean NOT NULL);
CREATE TABLE IF NOT EXISTS play_policy(id int PRIMARY KEY CHECK(id=1),days int[] NOT NULL DEFAULT ARRAY[5,6,0],teen_limit int NOT NULL DEFAULT 50);
INSERT INTO play_policy(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS ops_events(id text PRIMARY KEY,actor text REFERENCES accounts,kind text NOT NULL,at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS ops_events_at ON ops_events(at,kind);
CREATE TABLE IF NOT EXISTS runtime_log(id bigserial PRIMARY KEY,at timestamptz NOT NULL DEFAULT now(),category text NOT NULL,uid text,summary text NOT NULL);
CREATE TABLE IF NOT EXISTS payment_receipts(id text PRIMARY KEY,actor text REFERENCES accounts,amount numeric NOT NULL CHECK(amount>0),paid_at timestamptz NOT NULL,simulated boolean NOT NULL DEFAULT true);
ALTER TABLE channel_limits ADD COLUMN IF NOT EXISTS ad_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE channel_limits ADD COLUMN IF NOT EXISTS cooldown_seconds int NOT NULL DEFAULT 0;
ALTER TABLE channel_limits ADD COLUMN IF NOT EXISTS mock_seconds int NOT NULL DEFAULT 3;
CREATE TABLE IF NOT EXISTS service_notes(id text PRIMARY KEY,actor text NOT NULL REFERENCES accounts,author text NOT NULL,body text NOT NULL,created timestamptz NOT NULL DEFAULT now(),closed timestamptz);
CREATE OR REPLACE FUNCTION auto_reward_letter() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.kind IN ('opening','gift') THEN
 INSERT INTO player_mail(id,actor,title,body,coins,attachments,sender,claimed,expires)
 VALUES(NEW.kind||'.'||NEW.actor,NEW.actor,CASE WHEN NEW.kind='gift' THEN '首充茶礼已到账' ELSE '欢迎来茶馆' END,
 CASE WHEN NEW.kind='gift' THEN '绝版头像框与高级场体验券已放入您的背包。' ELSE '新手礼已存入账户，愿您在茶馆玩得愉快。' END,0,
 CASE WHEN NEW.kind='gift' THEN jsonb_build_array(jsonb_build_object('type','coins','qty',NEW.coins),jsonb_build_object('type','first-frame','qty',1),jsonb_build_object('type','high-ticket','qty',3))
 ELSE jsonb_build_array(jsonb_build_object('type','coins','qty',NEW.coins),jsonb_build_object('type','points','qty',NEW.points)) END,
 '乐悠茶馆',now(),now()+interval '30 days') ON CONFLICT DO NOTHING;
 END IF; RETURN NEW;
END $f$;
DROP TRIGGER IF EXISTS reward_letter ON ledger;
CREATE TRIGGER reward_letter AFTER INSERT ON ledger FOR EACH ROW WHEN(NEW.kind IN ('opening','gift')) EXECUTE FUNCTION auto_reward_letter();
CREATE TABLE IF NOT EXISTS ops_schema_versions(id text PRIMARY KEY);
WITH first_run AS (INSERT INTO ops_schema_versions VALUES('anchor-10') ON CONFLICT DO NOTHING RETURNING id)
UPDATE channel_limits SET opening=10 WHERE opening=5000 AND EXISTS(SELECT 1 FROM first_run);`;
const date="(now() AT TIME ZONE 'Asia/Shanghai')::date";
const popupSelect=`SELECT p.id,p.name,p.target,p.frequency,p.priority,p.cover IS NOT NULL AS poster,p.mime,p.cover_version,p.cover_aspect,
 CASE (CASE WHEN p.id='signin' THEN 'login' ELSE p.frequency END) WHEN 'daily' THEN ${date}::text WHEN 'new' THEN 'first' ELSE $2 END AS bucket
 FROM hall_popups p JOIN accounts a ON a.id=$1 WHERE p.enabled AND (p.channel='all' OR p.channel=a.channel)
 AND (p.starts IS NULL OR p.starts<=now()) AND (p.ends IS NULL OR p.ends>now())
 AND (p.id<>'first' OR a.ageprofile NOT IN ('child','teen'))
 AND (p.id<>'first' OR NOT EXISTS(SELECT 1 FROM ledger WHERE actor=a.id AND kind='gift'))
 AND (p.id<>'signin' OR NOT EXISTS(SELECT 1 FROM ledger WHERE actor=a.id AND kind='signin' AND day=${date}))
 AND (p.frequency<>'new' OR EXISTS(SELECT 1 FROM hall_launches h JOIN ledger l ON l.actor=h.actor AND l.kind='opening' AND l.day=${date} WHERE h.actor=a.id AND h.launch=$2))`;
export async function popupQueue(tx:Transaction,actor:string,launch:string,present?:string){
  if(!/^[a-zA-Z0-9-]{8,80}$/.test(launch))throw Error('请重新进入大厅');
  await tx.query('INSERT INTO hall_launches SELECT id,$2 FROM accounts WHERE id=$1 ON CONFLICT DO NOTHING',[actor,launch]);
  const {rows}=await tx.query<any>(`SELECT p.* FROM (${popupSelect}) p WHERE NOT EXISTS(SELECT 1 FROM popup_views v WHERE v.actor=$1 AND v.id=p.id AND v.bucket=p.bucket) ORDER BY (p.id='signin'),p.priority DESC,p.id`,[actor,launch]);
  if(!present)return rows;
  const first=rows[0];if(first?.id!==present)return {shown:false};
  const saved=await tx.query('INSERT INTO popup_views VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id',[actor,present,first.bucket]);
  return {shown:saved.rows.length===1,popup:first};
}
export const attachmentTypes=['coins','points','shortticket','teamticket','invite','makeup','back','frame','bubble','style-trial','high-ticket'] as const;
export type Attachment={type:string;qty:number};
export function attachments(value:unknown,allowCoins:boolean,allowed:string[]=[]):Attachment[]{
  if(!Array.isArray(value)||value.length>8)throw Error('最多可添加八种附件');
  const seen=new Set<string>();
  return value.map(a=>{
    if(!a||(!attachmentTypes.includes(a.type)&&!allowed.includes(a.type))||!Number.isSafeInteger(a.qty)||a.qty<1||a.qty>10000||seen.has(a.type))throw Error('请检查附件种类与数量');
    if(a.type==='coins'&&!allowCoins)throw Error('元宝发放须经工单审批');
    seen.add(a.type);return {type:a.type,qty:a.qty};
  });
}
export async function syncLetters(tx:Transaction,actor:string,channel:string){
  await tx.query("DELETE FROM player_mail m WHERE actor=$1 AND expires<now()-interval '7 days' AND (campaign IS NULL OR EXISTS(SELECT 1 FROM campaigns c WHERE c.id=m.campaign AND c.ends<=now()))",[actor]);
  await tx.query(`INSERT INTO player_mail(id,actor,campaign,title,body,coins,sender,attachments,expires)
    SELECT c.id||'.'||$1,$1,c.id,title,body,coins,sender,attachments,now()+make_interval(days=>valid_days)
    FROM campaigns c WHERE channel=$2 AND starts<=now() AND ends>now() ON CONFLICT DO NOTHING`,[actor,channel]);
}
export async function mailList(tx:Transaction,actor:string,channel:string,page=0){
  await syncLetters(tx,actor,channel);
  const {rows}=await tx.query<any>(`SELECT id,title,body,sender,coins,attachments,created,opened IS NOT NULL AS read,claimed IS NOT NULL AS claimed,expires,coalesce(expires<=now(),false) AS expired FROM player_mail
    WHERE actor=$1 AND (expires IS NULL OR expires>now()-interval '7 days') ORDER BY created DESC,id DESC LIMIT 24 OFFSET $2`,[actor,page*24]);
  return rows.map(m=>({...m,created:m.created.toISOString(),expires:m.expires?.toISOString()??null,attachments:[...(m.coins?[{type:'coins',qty:m.coins}]:[]),...m.attachments]}));
}
export async function mailboxState(tx:Transaction,id:string){
  const {rows:[r]}=await tx.query<{total:number;unread:number;ready:number}>(`SELECT count(*)::int total,
    count(*) FILTER(WHERE opened IS NULL AND (expires IS NULL OR expires>now()))::int unread,
    count(*) FILTER(WHERE claimed IS NULL AND (expires IS NULL OR expires>now()) AND (coins>0 OR attachments<>'[]'::jsonb))::int ready
    FROM player_mail WHERE actor=$1 AND (expires IS NULL OR expires>now()-interval '7 days')`,[id]);return r;
}
export async function receiveMail(tx:Transaction,id:string,mail:string,mode:'read'|'one'|'all'){
  const {rows}=await tx.query<any>(`SELECT id,coins,attachments,claimed,manual_coins,coalesce(expires<=now(),false) expired FROM player_mail WHERE actor=$1 AND
    (CASE WHEN $3='all' THEN claimed IS NULL AND (expires IS NULL OR expires>now()) AND (coins>0 OR attachments<>'[]'::jsonb) ELSE id=$2 END) ORDER BY id FOR UPDATE`,[id,mail,mode]);
  if(!rows.length&&mode!=='all')throw Error('找不到此邮件');
  const awarded=new Map<string,number>();
  for(const m of rows){
    await tx.query('UPDATE player_mail SET opened=coalesce(opened,now()) WHERE id=$1',[m.id]);
    if(mode==='read'||m.claimed)continue;
    if(m.expired)throw Error('邮件已过期');
    const items:Attachment[]=m.attachments;const amount=(type:string)=>items.find(a=>a.type===type)?.qty??0;
    const coins=m.coins+amount('coins'),points=amount('points'),short=amount('shortticket'),team=amount('teamticket');
    if(!coins&&!items.length)continue;
    if(coins&&!(await tx.query('UPDATE fund SET coins=coins-$1 WHERE id=1 AND coins>=$1 RETURNING id',[coins])).rows.length)throw Error('补给暂未到账，请稍后再试');
    await tx.query('UPDATE accounts SET coins=coins+$2,points=points+$3,shorttickets=shorttickets+$4,teamtickets=teamtickets+$5 WHERE id=$1',[id,coins,points,short,team]);
    await tx.query("INSERT INTO ledger(actor,kind,ref,coins,points,tickets,teamtickets) VALUES($1,$7,$2,$3,$4,$5,$6)",[id,m.id,coins,points,short,team,m.manual_coins?'admin-mail':'mail']);
    for(const a of items){
      if(a.type==='ad-free')await extendAdFree(tx,id,(await accountEconomy(tx,id)).adFreeDays*a.qty);
      else if(!['points','coins','shortticket','teamticket'].includes(a.type))await giveItem(tx,id,a.type,a.qty);
    }
    await tx.query('UPDATE player_mail SET claimed=now() WHERE id=$1',[m.id]);
    for(const a of [...items,...(m.coins?[{type:'coins',qty:m.coins}]:[])])awarded.set(a.type,(awarded.get(a.type)??0)+a.qty);
  }
  return {awarded:Array.from(awarded,([type,qty])=>({type,qty}))};
}
export function parseCover(url:unknown){
  if(!url)return null;
  const matched=typeof url==='string'&&/^data:image\/(jpeg|png|webp);base64,([a-zA-Z0-9+/=]+)$/.exec(url);
  if(!matched)throw Error('请上传 JPG、PNG 或 WebP 海报');
  const buf=Buffer.from(matched[2],'base64'),magic=buf.subarray(0,12);
  if(buf.length<16||buf.length>720*1024||!(matched[1]==='jpeg'?magic[0]===255&&magic[1]===216&&magic[2]===255:matched[1]==='png'?magic.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')):magic.toString('ascii',0,4)==='RIFF'&&magic.toString('ascii',8,12)==='WEBP'))throw Error('海报格式无效或超过 720 KB');
  return {buf,mime:'image/'+matched[1]};
}
export async function editPopup(tx:Transaction,v:Record<string,any>){
  const id=String(v.id||randomUUID()),preset=['signin','first'].includes(id);
  if(v.action==='deletePopup'){
    if(preset)throw Error('系统基础弹窗不可删除，仅可停用');
    await tx.query('DELETE FROM hall_popups WHERE id=$1',[id]);return;
  }
  if(typeof v.enabled!=='boolean')throw Error('请选择启停状态');
  if(preset){
    if(Object.keys(v).some(k=>!['action','key','id','enabled','reason'].includes(k)))throw Error('系统基础弹窗仅可启用或停用');
    await tx.query('UPDATE hall_popups SET enabled=$2 WHERE id=$1',[id,v.enabled]);return;
  }
  if(!v.name?.trim()||v.name.length>40||!['shop','recharge'].includes(v.target)||!['daily','login','new'].includes(v.frequency)||!['all','wechat','douyin','qq'].includes(v.channel)||!Number.isInteger(v.priority)||Math.abs(v.priority)>9999||!Number.isFinite(Date.parse(v.starts))||!(Date.parse(v.ends)>Date.parse(v.starts)))throw Error('请检查弹窗名称、排期与优先级');
  const cover=parseCover(v.cover);
  const aspect=typeof v.aspect==='number'&&Number.isFinite(v.aspect)&&v.aspect>0&&v.aspect<100?v.aspect:null;
  await tx.query(`INSERT INTO hall_popups(id,name,target,frequency,priority,enabled,channel,starts,ends,cover,mime,cover_aspect) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name,target=excluded.target,frequency=excluded.frequency,priority=excluded.priority,enabled=excluded.enabled,channel=excluded.channel,starts=excluded.starts,ends=excluded.ends,cover=coalesce(excluded.cover,hall_popups.cover),mime=coalesce(excluded.mime,hall_popups.mime),cover_aspect=CASE WHEN excluded.cover IS NULL THEN hall_popups.cover_aspect ELSE excluded.cover_aspect END,cover_version=hall_popups.cover_version+CASE WHEN excluded.cover IS NOT NULL THEN 1 ELSE 0 END`,[id,v.name.trim(),v.target,v.frequency,v.priority,v.enabled,v.channel,v.starts,v.ends,cover?.buf??null,cover?.mime??null,aspect]);
}
