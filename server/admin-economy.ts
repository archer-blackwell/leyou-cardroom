import type {Transaction} from '@electric-sql/pglite';
import {randomUUID} from 'node:crypto';

import {hallSchema,mailList,receiveMail} from './hall-content.ts';
export const channels=['wechat','douyin','qq'] as const;
export const adminSchema=`
  ALTER TABLE accounts ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'wechat';
  ALTER TABLE accounts ADD COLUMN IF NOT EXISTS banned boolean NOT NULL DEFAULT false;
  CREATE TABLE IF NOT EXISTS channel_limits(channel text PRIMARY KEY, ad_limit int NOT NULL CHECK(ad_limit BETWEEN 0 AND 100), opening int NOT NULL CHECK(opening BETWEEN 0 AND 100000));
  ALTER TABLE channel_limits ADD COLUMN IF NOT EXISTS ecpm numeric CHECK(ecpm>=0);
  INSERT INTO channel_limits(channel,ad_limit,opening) VALUES('wechat',5,10),('douyin',5,10),('qq',5,10) ON CONFLICT DO NOTHING;
  CREATE TABLE IF NOT EXISTS admin_audit(actor text, request text, operation jsonb NOT NULL, created timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(actor,request));
  CREATE TABLE IF NOT EXISTS campaigns(id text PRIMARY KEY, channel text NOT NULL REFERENCES channel_limits, starts timestamptz NOT NULL, ends timestamptz NOT NULL, title text NOT NULL, body text NOT NULL, coins int NOT NULL CHECK(coins>=0), CHECK(ends>starts));
  CREATE TABLE IF NOT EXISTS player_mail(id text PRIMARY KEY, actor text NOT NULL REFERENCES accounts, title text NOT NULL, body text NOT NULL, coins int NOT NULL CHECK(coins>=0), created timestamptz NOT NULL DEFAULT now(), claimed timestamptz, campaign text REFERENCES campaigns, UNIQUE(actor,campaign));
  CREATE INDEX IF NOT EXISTS mail_actor ON player_mail(actor,created DESC);
  CREATE TABLE IF NOT EXISTS marketing_active(actor text NOT NULL REFERENCES accounts, day date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Shanghai')::date, PRIMARY KEY(actor,day));
  CREATE TABLE IF NOT EXISTS ad_views(actor text NOT NULL REFERENCES accounts, id text NOT NULL, channel text NOT NULL, day date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Shanghai')::date, started timestamptz NOT NULL DEFAULT now(), finished timestamptz, ip_tag text, device_tag text, limit_at_start int NOT NULL, PRIMARY KEY(actor,id));
  ALTER TABLE ad_views ADD COLUMN IF NOT EXISTS ecpm numeric;
  CREATE INDEX IF NOT EXISTS ad_day ON ad_views(day,channel);`+hallSchema;

export async function channelSettings(tx:Transaction,channel:string){
  const {rows}=await tx.query<{ad_limit:number;opening:number;ecpm:string|null;ad_enabled:boolean;cooldown_seconds:number;mock_seconds:number}>('SELECT * FROM channel_limits WHERE channel=$1',[channel]);
  if(!rows.length)throw Error('请选择有效渠道');
  return rows[0];
}

export async function inbox(tx:Transaction,id:string,channel:string){
  return mailList(tx,id,channel);
}
export async function claimMail(tx:Transaction,id:string,mail:string){
  return receiveMail(tx,id,mail,'one');
}

export async function observeActive(tx:Transaction,id:string){
  await tx.query('INSERT INTO marketing_active(actor) VALUES($1) ON CONFLICT DO NOTHING',[id]);
}

export interface AdContext {ipTag?:string;deviceTag?:string}
export async function adStarted(tx:Transaction,id:string,channel:string,key:string,context:AdContext){
  if(typeof key!=='string'||!key.trim()||key.length>100)throw Error('视频记录已更新，请重试');
  const settings=await channelSettings(tx,channel);
  if(!settings.ad_enabled)throw Error('该渠道视频补给暂未开放');
  if((await tx.query("SELECT 1 FROM ad_views WHERE actor=$1 AND started>now()-make_interval(secs=>$2)",[id,settings.cooldown_seconds])).rows.length)throw Error('请稍后再观看');
  const {rows:[today]}=await tx.query<{n:number}>("SELECT count(*)::int n FROM ledger WHERE actor=$1 AND kind='ad' AND day=(now() AT TIME ZONE 'Asia/Shanghai')::date",[id]);
  if(today.n>=settings.ad_limit&&!(await tx.query(`SELECT 1 FROM inventory i,item_config c WHERE i.actor=$1 AND i.sku='ad-pass' AND i.qty>0 AND c.body->>'adMode'='extra'`,[id])).rows.length)throw Error('今日补给已用完');
  await tx.query('INSERT INTO ad_views(actor,id,channel,ip_tag,device_tag,limit_at_start,ecpm,mock_seconds) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,key,channel,context.ipTag??null,context.deviceTag??null,settings.ad_limit,settings.ecpm,settings.mock_seconds]);
}
export async function adFinished(tx:Transaction,id:string,view?:string){
  // Legacy clients only send a completion; the reward ledger retains these without inventing an impression.
  const active=await tx.query('SELECT 1 FROM channel_limits l JOIN accounts a USING(channel) WHERE a.id=$1 AND l.ad_enabled',[id]);
  if(!active.rows.length)throw Error('该渠道视频补给暂未开放');
  const {rows}=await tx.query<{id:string;ready:boolean}>(`SELECT id,started+make_interval(secs=>mock_seconds)<=clock_timestamp() ready FROM ad_views WHERE actor=$1 AND ($2::text IS NULL OR id=$2)
    AND finished IS NULL AND started>=now()-interval '1 hour' ORDER BY started DESC LIMIT 1 FOR UPDATE`,[id,view??null]);
  if(!rows.length){if(view)throw Error('视频领取记录已更新');return;}
  if(!rows[0].ready)throw Error('看完视频即可领取');
  await tx.query('UPDATE ad_views SET finished=now() WHERE actor=$1 AND id=$2',[id,rows[0].id]);
}
export function mailId(){return randomUUID();}
