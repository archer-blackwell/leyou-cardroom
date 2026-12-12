import {coinRewards,deduct,expireStock,inventory,library,saveLibrary,type Library} from './inventory.ts';
import {readMaterials,saveMaterials,materialSlots} from './materials.ts';
import {notifyAllRooms} from './room-watch.ts';
import {venueConfig,saveVenueConfig,type VenueConfig} from './venue-config.ts';
import {createHash} from 'node:crypto';
import {economyFor,setEconomy} from './economy.ts';
import {checkSession,securityGrants,writeAudit} from './admin-security.ts';
import {staffTransaction,verifyStaffPassword} from './admin-auth.ts';

import {attachments,editPopup} from './hall-content.ts';
import {operationsReport,exportRows} from './ops-report.ts';
import {friend} from './friends.ts';
import type {PGlite,Transaction} from '@electric-sql/pglite';
import {checkAccess,type AgeProfile} from './access.ts';
import {channels,mailId} from './admin-economy.ts';

const grants={
  super:['inventoryConfig','inventory','deductItem','saveInventory','support','refer','resolve','policy','savePolicy','metrics','export','players','detail','limits','popups','popup','deletePopup','mailbox','logs','ban','campaigns','campaign','mail','configure','venue','saveVenue','materials','saveMaterials','orders'],
  operations:['inventoryConfig','inventory','saveInventory','support','refer','resolve','popups','popup','deletePopup','mailbox','metrics','players','detail','limits','campaigns','campaign','mail','configure','venue','saveVenue','materials','saveMaterials','orders'],
  service:['support','refer','players','detail'],
  finance:['audit','metrics','export','orders'],
} as const;
export type Role=keyof typeof grants;
export type Staff={id:string;role:Role;grants?:readonly string[];ip?:string;session?:string;centralAuth?:string};
export function permissions(role:Role):readonly string[]{return [...grants[role],...securityGrants[role]];}
export class AdminError extends Error{
  status:number;constructor(status:number,message:string){super(message);this.status=status;}
}
const uid="upper(substr(encode(sha256(convert_to('tea-public:'||a.id,'UTF8')),'hex'),1,9))";
const field=(v:unknown,max:number,required=true)=>{
  if(v===undefined&&!required)return '';
  if(typeof v!=='string'||v.length>max||(required&&!v.trim()))throw new AdminError(400,'请检查填写内容');
  return v.trim();
};
function integer(v:unknown,max:number){
  if(typeof v!=='number'||!Number.isInteger(v)||v<0||v>max)throw new AdminError(400,'数量超出范围');return v;
}
function channel(v:unknown){
  if(!channels.some(c=>c===v))throw new AdminError(400,'渠道无效');return v as string;
}
function during(s:string){const date=new Date(s);if(!Number.isFinite(date.getTime()))throw new AdminError(400,'活动时间无效');return date;}
function offset(value:string|null){
  if(value===null)return 0;if(!/^\d{1,7}$/.test(value))throw new AdminError(400,'页码无效');
  return Number(value)*50;
}
const displayPhone=(value:string|null)=>value?value.replace(/^(.*)(.{4})$/,'•••• $2'):'';
const allow=(staff:Staff,action:string)=>{if(!permissions(staff.role).includes(action)||(staff.grants&&!staff.grants.includes(action)))throw new AdminError(403,'当前岗位无权使用此功能');};

export async function adminRead(db:PGlite,staff:Staff,action:string,q=new URLSearchParams()){
  allow(staff,action);
  const off=offset(q.get('page')),ch=q.get('channel')||'';
  if(ch)channel(ch);
  return db.transaction(async tx=>{
    await checkSession(tx,staff,action);
    if(action==='export'){try{return {csv:await exportRows(tx,q)};}catch(e){if((e as Error).message.includes('日期范围')||(e as Error).message==='报表类型无效')throw new AdminError(400,(e as Error).message);throw e;}}
    if(action==='metrics'){
      const days=Number(q.get('days')??7);if(![7,14,30].includes(days))throw new AdminError(400,'日期范围无效');
      return operationsReport(tx,days,ch);
    }
    if(action==='support')return (await tx.query(`SELECT n.id,${uid} uid,coalesce(a.nickname,'茶友') nickname,author,body,created,closed FROM service_notes n JOIN accounts a ON a.id=n.actor ORDER BY (closed IS NULL) DESC,created DESC LIMIT 50 OFFSET $1`,[off])).rows;
    if(action==='policy')return (await tx.query('SELECT days,teen_limit FROM play_policy WHERE id=1')).rows[0];
    if(action==='popups')return (await tx.query("SELECT id,name,channel,target,priority,frequency,starts,ends,enabled,cover IS NOT NULL AS poster FROM hall_popups ORDER BY (id='signin'),priority DESC,id")).rows;
    if(action==='logs')return (await tx.query("SELECT * FROM runtime_log WHERE ($1='' OR category=$1) ORDER BY id DESC LIMIT 50 OFFSET $2",[q.get('category')||'',off])).rows;
    if(action==='mailbox')return (await tx.query("SELECT title,sender,max(created) created,count(*)::int delivered,count(opened)::int opened,count(claimed)::int claimed FROM player_mail GROUP BY coalesce(campaign,split_part(id,'.',1)),title,sender ORDER BY max(created) DESC LIMIT 50 OFFSET $1",[off])).rows;
    if(action==='materials'){
      const {catalog}=await venueConfig(tx);
      const slots=materialSlots.map(s=>s.group==='skins'?{...s,label:catalog.find(c=>c.sku===s.key)?.name??s.label}:s);
      return {config:await readMaterials(tx),slots};
    }
    if(action==='inventoryConfig')return library(tx);
    if(action==='inventory'){
      const target=field(q.get('uid'),9).toUpperCase();
      const {rows}=await tx.query<{id:string}>(`SELECT a.id FROM accounts a WHERE ${uid}=$1`,[target]);
      if(rows.length!==1)throw new AdminError(404,'请核对玩家编号');
      await expireStock(tx,rows[0].id);
      return {uid:target,items:await inventory(tx,rows[0].id,await library(tx))};
    }
    if(action==='venue')return venueConfig(tx);
    if(action==='limits'){
      const settings=(await tx.query<any>('SELECT * FROM channel_limits ORDER BY channel')).rows;
      for(const row of settings)row.economy=await economyFor(tx,row.channel);
      return settings;
    }
    if(action==='campaigns')return (await tx.query('SELECT c.*, (SELECT count(*) FROM player_mail m WHERE m.campaign=c.id) delivered,(SELECT count(*) FROM player_mail m WHERE m.campaign=c.id AND m.claimed IS NOT NULL) claimed FROM campaigns c ORDER BY starts DESC LIMIT 50 OFFSET $1',[off])).rows;
    if(action==='audit')return (await tx.query(`SELECT coalesce(s.username,a.actor) actor,a.request,a.operation,a.created,a.role,a.ip,a.verification,a.target_uid,a.amount,a.reason FROM admin_audit a LEFT JOIN admin_staff s ON s.id=a.actor ORDER BY a.created DESC LIMIT 50 OFFSET $1`,[off])).rows;
    if(action==='orders')return (await tx.query(`SELECT * FROM (SELECT ${uid} uid,l.day::text,a.channel,6::float8 amount,true simulated FROM ledger l JOIN accounts a ON a.id=l.actor WHERE kind='gift'
        UNION ALL SELECT ${uid},(p.paid_at AT TIME ZONE 'Asia/Shanghai')::date::text,a.channel,p.amount::float8,false FROM payment_receipts p JOIN accounts a ON a.id=p.actor WHERE NOT simulated) o
      WHERE ($1='' OR channel=$1) ORDER BY day DESC,uid LIMIT 50 OFFSET $2`,[ch,off])).rows;
    if(action==='players'){
      const number=field(q.get('uid')||'',64,false),phone=field(q.get('phone')||'',32,false),nick=field(q.get('nickname')||'',60,false);
      const {rows}=await tx.query<any>(`SELECT a.id, ${uid} uid, coalesce(to_jsonb(a)->>'nickname','茶友'||${uid}) nickname,to_jsonb(a)->>'phone' phone,
        a.channel,a.ageprofile,a.coins,a.points,a.banned,(SELECT coalesce(game->>'variant','斗地主') FROM rooms WHERE seats ? a.id GROUP BY 1 ORDER BY count(*) DESC LIMIT 1) favorite,a.seen>now()-interval '45 seconds' AS online,(SELECT min(day) FROM ledger WHERE actor=a.id AND kind='opening') AS registered,
        (SELECT coalesce(sum(qty),0) FROM point_lots WHERE actor=a.id AND expires BETWEEN current_date AND current_date+7) expiring,(SELECT count(*) FROM rooms WHERE seats ? a.id AND finished IS NOT NULL) games FROM accounts a WHERE ($1='' OR ${uid} LIKE upper($1)||'%')
        AND ($2='' OR to_jsonb(a)->>'phone'=$2) AND ($3='' OR strpos(lower(coalesce(to_jsonb(a)->>'nickname','茶友'||${uid})),lower($3))>0)
        AND ($4='' OR channel=$4) ORDER BY a.id LIMIT 50 OFFSET $5`,[number,phone,nick,ch,off]);
      return rows.map(r=>({...r,phone:displayPhone(r.phone),identity:r.ageprofile==='unverified'?'待实名':'已实名',access:accessLabel(r.ageprofile,r.banned)}));
    }
    if(action==='detail'){
      const player=field(q.get('id'),80),tab=q.get('tab')||'ledger';
      if(tab==='ledger')return (await tx.query(`SELECT day::text,kind,ref,coins,points,tickets,teamtickets FROM ledger WHERE actor=$1 AND ($3='' OR ($3='coins' AND coins<>0) OR ($3='points' AND points<>0) OR ($3='tickets' AND (tickets<>0 OR teamtickets<>0))) ORDER BY day DESC,recorded_at DESC NULLS LAST,ref LIMIT 50 OFFSET $2`,[player,off,q.get('asset')||''])).rows;
      if(tab==='risk'){
        const wins=(await tx.query<{n:number;wins:number}>(`SELECT count(*)::int n,count(*) FILTER(WHERE coins>0)::int wins FROM (SELECT coins FROM ledger WHERE actor=$1 AND kind='settle' ORDER BY day DESC,recorded_at DESC NULLS LAST,ref LIMIT 10) r`,[player])).rows[0];
        const records=(await tx.query(`SELECT at,category,summary FROM runtime_log WHERE uid=(SELECT ${uid} FROM accounts a WHERE id=$1) AND category IN ('ad','identity') ORDER BY at DESC LIMIT 50`,[player])).rows;
        return {wins,records};
      }
      if(tab==='lots')return (await tx.query("SELECT day::text AS acquired,(day+interval '3 months')::date::text expires,kind,points FROM ledger WHERE actor=$1 AND points>0 ORDER BY day DESC LIMIT 50 OFFSET $2",[player,off])).rows;
      if(tab==='games')return (await tx.query(`SELECT r.id,r.created,coalesce(game->>'variant','斗地主') variant,game->>'phase' phase,practice,
        (SELECT array_agg(coalesce(a.nickname,'茶友') ORDER BY seat.n) FROM jsonb_array_elements_text(seats) WITH ORDINALITY seat(actor,n) LEFT JOIN accounts a ON a.id=seat.actor WHERE seat.actor<>$1) peers,
        CASE WHEN r.finished IS NULL THEN '进行中' WHEN l.coins>0 THEN '赢' WHEN l.coins<0 THEN '输' ELSE '已结束' END outcome FROM rooms r LEFT JOIN ledger l ON l.actor=$1 AND l.kind='settle' AND l.ref=r.id
        WHERE seats ? $1 ORDER BY r.created DESC,r.id LIMIT 20 OFFSET $2`,[player,off])).rows;
      throw new AdminError(400,'记录类型无效');
    }
    throw new AdminError(404,'功能不存在');
  });
}
function accessLabel(age:AgeProfile,banned:boolean){
  if(banned)return '账号封禁';if(age==='adult')return '成年';if(age==='unverified')return '待验证';
  try{checkAccess(age,'move');return '未成年 · 可游玩';}catch{return '未成年 · 限制时段';}
}
function validDays(n:unknown){const days=integer(n??7,365);if(!days)throw new AdminError(400,'请填写有效天数');return days;}
async function validatedItems(tx:Transaction,input:Record<string,unknown>,coins:boolean){
  if(input.coins)throw new AdminError(400,'元宝发放须经工单审批');
  const catalog=(await library(tx)).items;
  try{
    const items=attachments(input.attachments??[],coins,catalog.map(x=>x.sku));
    const coinItems=coinRewards(catalog),needsPassword=items.some(a=>coinItems.has(a.type));
    if(needsPassword&&!coins)throw Error('含元宝的礼包仅可由超管通过邮件发放');
    return {items,needsPassword};
  }catch(e){throw new AdminError(400,(e as Error).message);}
}
export async function adminWrite(db:PGlite,staff:Staff,input:Record<string,unknown>){
  const action=field(input.action,20),key=field(input.key,80);
  allow(staff,action);
  if(!['saveInventory','deductItem','configure','saveVenue','saveMaterials','campaign','ban','mail','popup','deletePopup','savePolicy','refer','resolve'].includes(action))throw new AdminError(400,'操作类型无效');
  let materialsChanged=false;
  const result=await staffTransaction(db,async tx=>{
    await checkSession(tx,staff,action);
    const {password:_password,cover,...auditable}=input;
    const safeInput={...auditable,action,key,reason:typeof input.reason==='string'?input.reason.trim():input.reason,...(typeof cover==='string'?{coverHash:createHash('sha256').update(cover).digest('hex')}:{})};
    const {rows}=await tx.query<{same:boolean}>('SELECT operation @> $3::jsonb AND operation-$4 = $3::jsonb AS same FROM admin_audit WHERE actor=$1 AND request=$2',[staff.id,key,JSON.stringify(safeInput),'verification']);
    if(rows.length){if(!rows[0].same)throw new AdminError(409,'操作编号已用于其他请求');return {ok:true};}
    if(action==='deletePopup'&&(input.id==='first'||input.id==='signin'))throw new AdminError(400,'系统基础弹窗不可删除，仅可停用');
    const reason=field(input.reason,200);
    const meta:{uid?:string;amount?:number;verification?:string}={};
    if(action==='saveInventory'){
      let needsPassword:boolean;
      try{needsPassword=await saveLibrary(tx,input.config as Library);}catch(e){throw new AdminError(400,(e as Error).message);}
      if(needsPassword){
        if(staff.role!=='super')throw new AdminError(403,'含元宝的奖励池只能由超管修改');
        await verifyStaffPassword(tx,staff,input.password);
        meta.verification='密码';
      }
    }else if(action==='deductItem'){
      if(staff.role!=='super')throw new AdminError(403,'仅超管可扣除道具');
      await verifyStaffPassword(tx,staff,input.password);
      const target=field(input.uid,9).toUpperCase(),sku=field(input.sku,48),qty=integer(input.qty,10000);
      const {rows}=await tx.query<{id:string}>(`SELECT a.id FROM accounts a WHERE ${uid}=$1 FOR UPDATE`,[target]);
      if(rows.length!==1)throw new AdminError(404,'请核对玩家编号');
      if(!(await library(tx)).items.some(i=>i.sku===sku))throw new AdminError(400,'请核对道具编号');
      const id=rows[0].id;
      await expireStock(tx,id);
      try{await deduct(tx,id,sku,qty);}catch(e){throw new AdminError(400,(e as Error).message);}
      if(sku==='teamticket'||sku==='shortticket'){
        await tx.query("INSERT INTO ledger(actor,kind,ref,coins,tickets,teamtickets) VALUES($1,'item-deduct',$2,0,$3,$4)",[id,mailId(),sku==='shortticket'?-qty:0,sku==='teamticket'?-qty:0]);
      }
      meta.uid=target;meta.verification='密码';
    }else if(action==='refer'){
      const target=field(input.uid,9).toUpperCase(),body=field(input.body,300);
      if(!(await tx.query(`INSERT INTO service_notes(id,actor,author,body) SELECT $1,a.id,$2,$3 FROM accounts a WHERE ${uid}=$4 RETURNING id`,[mailId(),staff.id,body,target])).rows.length)throw new AdminError(404,'玩家不存在');
    }else if(action==='resolve'){
      const body=field(input.body,300),id=field(input.id,100);
      const row=(await tx.query<{actor:string}>('UPDATE service_notes SET closed=now() WHERE id=$1 AND closed IS NULL RETURNING actor',[id])).rows[0];if(!row)throw new AdminError(409,'工单已处理');
      await tx.query("INSERT INTO player_mail(id,actor,title,body,sender,coins,expires) VALUES($1,$2,'客服回复',$3,'茶馆客服',0,now()+interval '30 days')",[mailId(),row.actor,body]);
    }else if(action==='savePolicy'){
      if(!Array.isArray(input.days)||input.days.some(x=>![5,6,0].includes(x)))throw new AdminError(400,'开放日只能从周五、六、日选择');
      await tx.query('UPDATE play_policy SET days=$1::int[],teen_limit=$2 WHERE id=1',[input.days,integer(input.teenLimit,50)]);
    }else if(action==='popup'||action==='deletePopup'){
      try{await editPopup(tx,input);}catch(e){throw new AdminError(400,(e as Error).message);}
    }else if(action==='saveMaterials'){
      try{await saveMaterials(tx,input.config);}catch(e){throw new AdminError(400,(e as Error).message);}
      materialsChanged=true;
    }else if(action==='saveVenue'){
      try{await saveVenueConfig(tx,input.config as VenueConfig);}catch(e){throw new AdminError(400,(e as Error).message);}
    }else if(action==='configure'){
      const c=channel(input.channel),limit=integer(input.adLimit,100),opening=integer(input.opening,100000);
      if(input.economy!==undefined){try{await setEconomy(tx,c,input.economy as any);}catch(e){throw new AdminError(400,(e as Error).message);}}
      if(typeof input.adEnabled==='boolean')await tx.query('UPDATE channel_limits SET ad_enabled=$2,cooldown_seconds=$3,mock_seconds=$4 WHERE channel=$1',[c,input.adEnabled,integer(input.cooldownSeconds,86400),integer(input.mockSeconds,120)]);
      if(input.ecpm!==undefined){
        if(input.ecpm!==null && (typeof input.ecpm!=='number'||!Number.isFinite(input.ecpm)||input.ecpm<0||input.ecpm>10000))throw new AdminError(400,'预估单价无效');
        await tx.query('UPDATE channel_limits SET ad_limit=$2,opening=$3,ecpm=$4 WHERE channel=$1',[c,limit,opening,input.ecpm]);
      }else await tx.query('UPDATE channel_limits SET ad_limit=$2,opening=$3 WHERE channel=$1',[c,limit,opening]);
    }else if(action==='campaign'){
      const starts=during(field(input.starts,50)),ends=during(field(input.ends,50));
      if(ends<=starts)throw new AdminError(400,'结束时间应晚于开始时间');
      const {items}=await validatedItems(tx,input,false);
      await tx.query('INSERT INTO campaigns(id,channel,starts,ends,title,body,coins,sender,attachments,valid_days) VALUES($1,$2,$3,$4,$5,$6,0,$7,$8,$9)',
        [mailId(),channel(input.channel),starts,ends,field(input.title,40),field(input.body,300),field(input.sender||'乐悠茶馆',30),JSON.stringify(items),validDays(input.validDays)]);
    }else if(action==='mail'){
      const {items,needsPassword}=await validatedItems(tx,input,staff.role==='super'),scope=input.scope||'uid',who=field(input.uid||input.player||'',80,false);
      if(!['uid','all','channel'].includes(String(scope))||scope==='uid'&&!who)throw new AdminError(400,'请选择收件人');
      if(needsPassword){
        await verifyStaffPassword(tx,staff,input.password);
        meta.verification='密码';
      }
      let recipient=who;
      if(scope==='uid'){
        const {rows}=await tx.query<{id:string;uid:string}>(`SELECT a.id,${uid} uid FROM accounts a WHERE a.id=$1 OR ${uid}=upper($1) LIMIT 2`,[who]);
        if(rows.length!==1)throw new AdminError(400,'请核对收件人的 UID');
        recipient=rows[0].id;meta.uid=rows[0].uid;
      }
      const ch=scope==='channel'?channel(input.channel):'';
      const recipients=await tx.query(`INSERT INTO player_mail(id,actor,title,body,coins,sender,attachments,expires,manual_coins)
        SELECT $1||'.'||a.id,a.id,$2,$3,0,$4,$5::jsonb,now()+make_interval(days=>$6),$10 FROM accounts a
        WHERE $7='all' OR ($7='channel' AND a.channel=$8) OR ($7='uid' AND a.id=$9) RETURNING id`,
        [mailId(),field(input.title,40),field(input.body,500),field(input.sender||'乐悠茶馆',30),JSON.stringify(items),validDays(input.validDays),scope,ch,recipient,items.some(i=>i.type==='coins')]);
      if(items.some(i=>i.type==='coins')){
        meta.amount=items.filter(i=>i.type==='coins').reduce((n,i)=>n+i.qty,0)*recipients.rows.length;
      }

      if(!recipients.rows.length)throw new AdminError(400,'没有符合条件的收件人');
    }else{
      const player=field(input.player,80);
      if(!(await tx.query('SELECT 1 FROM accounts WHERE id=$1 FOR UPDATE',[player])).rows.length)throw new AdminError(404,'玩家不存在');
      if(action==='ban'){
        if(typeof input.banned!=='boolean')throw new AdminError(400,'账号状态无效');
        field(input.reason,200);
        if(input.banned)await friend(tx,player,{kind:'dismiss'});
        meta.uid=(await tx.query<{uid:string}>(`SELECT ${uid} uid FROM accounts a WHERE id=$1`,[player])).rows[0].uid;
        await tx.query('UPDATE accounts SET banned=$2,waiting=CASE WHEN $2 THEN false ELSE waiting END WHERE id=$1',[player,input.banned]);
      }
    }
    await writeAudit(tx,staff,{...safeInput,reason},meta);
    return {ok:true};
  });
  if(materialsChanged)notifyAllRooms();
  return result;
}
