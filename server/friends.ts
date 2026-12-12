import { randomInt,randomUUID,scryptSync,timingSafeEqual } from 'node:crypto';
import type { Transaction } from '@electric-sql/pglite';
import {holdPoints,restoreHold} from './point-wallet.ts';
import {defaultEconomy,type Venue} from './economy.ts';
import { startRegional,type RegionalUser } from './regional-room.ts';
export const friendSchema=`
CREATE TABLE IF NOT EXISTS invitations(id text PRIMARY KEY,code text UNIQUE NOT NULL,owner text NOT NULL,variant text NOT NULL,expires timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS guests(actor text PRIMARY KEY, invite text REFERENCES invitations(id) ON DELETE CASCADE);
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS premium_cost int NOT NULL DEFAULT 0;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS pass_hash text;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS turn_seconds int NOT NULL DEFAULT 15;`;
export type FriendAction={kind:'host';variant:string;premium?:boolean;password?:string;rules?:{turnSeconds?:number}}|{kind:'join';code:string;password?:string}|{kind:'dismiss'};
async function close(tx:Transaction,invite:any,refund:boolean){
  if(invite.premium_cost){
    if(refund){await tx.query('UPDATE accounts SET coins=coins+$1 WHERE id=$2',[invite.premium_cost,invite.owner]);await tx.query("INSERT INTO ledger(actor,kind,ref,coins) VALUES($1,'premium-release',$2,$3)",[invite.owner,invite.id,invite.premium_cost]);}
    else {await tx.query('UPDATE fund SET coins=coins+$1 WHERE id=1',[invite.premium_cost]);await tx.query("INSERT INTO ledger(actor,kind,ref,coins) VALUES($1,'premium-open',$2,0)",[invite.owner,invite.id]);}
  }
  if(refund && invite.voucher){
    await tx.query("INSERT INTO inventory VALUES($1,'invite',1) ON CONFLICT(actor,sku) DO UPDATE SET qty=inventory.qty+1",[invite.owner]);
    await tx.query("INSERT INTO ledger(actor,kind,coins,points,ref) VALUES($1,'friend-voucher-release',0,0,$2)",[invite.owner,invite.id]);
  }
  if(refund && !invite.voucher && !invite.premium_cost){
    await tx.query('UPDATE accounts SET points=points+120 WHERE id=$1',[invite.owner]);
    await tx.query("INSERT INTO ledger(actor,kind,coins,points,ref) VALUES($1,'friend-release',0,120,$2)",[invite.owner,invite.id]);
    if(invite.point_hold)await restoreHold(tx,invite.owner,invite.point_hold);
  }
  await tx.query('DELETE FROM invitations WHERE id=$1',[invite.id]);
}
export async function expireInvites(tx:Transaction){
  const old=await tx.query('SELECT * FROM invitations WHERE expires<=now() FOR UPDATE');
  for(const i of old.rows)await close(tx,i,true);
}
export async function currentInvite(tx:Transaction,id:string){
  const result=await tx.query<{code:string;variant:string;owner:string;voucher:boolean;n:number;premium_cost:number;turn_seconds:number}>(`SELECT i.premium_cost,i.turn_seconds,i.code,i.variant,i.owner,i.voucher,(SELECT count(*)::int FROM guests WHERE invite=i.id) n
    FROM invitations i JOIN guests g ON g.invite=i.id WHERE g.actor=$1`,[id]);
  const i=result.rows[0];return i?{code:i.code,variant:i.variant,owner:i.owner===id,voucher:i.voucher,count:i.n,protected:i.premium_cost>0,premium:i.premium_cost>0,rules:{turnSeconds:i.turn_seconds}}:null;
}
export async function friend(tx:Transaction,id:string,a:FriendAction,level:Venue=defaultEconomy.tiers[0],premiumCost=2){
  await expireInvites(tx);
  const existing=(await tx.query<any>('SELECT i.* FROM invitations i JOIN guests g ON g.invite=i.id WHERE g.actor=$1 FOR UPDATE',[id])).rows[0];
  if(a.kind==='dismiss'){
    if(!existing)return;
    if(existing.owner===id)await close(tx,existing,true);
    else await tx.query('DELETE FROM guests WHERE actor=$1',[id]);return;
  }
  if(existing){if(a.kind==='join'&&a.code===existing.code)return;throw Error('请先退出当前约局');}
  let invite:any;
  if(a.kind==='host'){
    if(!['够级','保皇','血战到底','推倒胡'].includes(a.variant))throw Error('请选择团队玩法或麻将');
    if(!a.premium&&(a.password||a.rules))throw Error('自定义规则和密码需创建顶级茶席');
    const premium=a.premium===true,seconds=a.rules?.turnSeconds??15;
    if(premium&&(typeof a.password!=='string'||a.password.trim().length<4||a.password.length>32||!a.rules||Object.keys(a.rules).some(k=>k!=='turnSeconds')||![15,20,30].includes(seconds)))throw Error('请设置 4 至 32 位房间密码并选择回合时长');
    const voucher=!premium&&(await tx.query("UPDATE inventory SET qty=qty-1 WHERE actor=$1 AND sku='invite' AND qty>0 RETURNING actor",[id])).rows.length>0;
    const heldLots=voucher||premium?null:await holdPoints(tx,id,120);
    if(!voucher&&!premium){const held=await tx.query('UPDATE accounts SET points=points-120 WHERE id=$1 AND points>=120 RETURNING id',[id]);if(!held.rows.length)throw Error('创建好友房需要 120 积分');}
    const ref=randomUUID();let code:string;
    do{code=String(randomInt(100000,1000000));}while((await tx.query('SELECT id FROM invitations WHERE code=$1',[code])).rows.length);
    if(premium&&!(await tx.query('UPDATE accounts SET coins=coins-$2 WHERE id=$1 AND coins>=$2 RETURNING id',[id,premiumCost])).rows.length)throw Error('顶级茶席元宝不足');
    invite=(await tx.query<any>("INSERT INTO invitations(id,code,owner,variant,expires,voucher,point_hold,premium_cost,pass_hash,turn_seconds) VALUES($1,$2,$3,$4,now()+interval '30 minutes',$5,$6,$7,$8,$9) RETURNING *",[ref,code,id,a.variant,voucher,JSON.stringify(heldLots),premium?premiumCost:0,premium?scryptSync(a.password!,ref,32).toString('hex'):null,seconds])).rows[0];
    await tx.query('INSERT INTO ledger(actor,kind,coins,points,ref) VALUES($1,$2,$3,$4,$5)',
      [id,premium?'premium-hold':voucher?'friend-voucher-hold':'friend-hold',premium?-premiumCost:0,voucher||premium?0:-120,ref]);
  }else{
    if(!/^\d{6}$/.test(a.code))throw Error('请输入六位房间号');
    invite=(await tx.query<any>('SELECT * FROM invitations WHERE code=$1 FOR UPDATE',[a.code])).rows[0];if(!invite)throw Error('房间已开局或过期');
    if(invite.pass_hash&&(typeof a.password!=='string'||a.password.length>32||!timingSafeEqual(scryptSync(a.password,invite.id,32),Buffer.from(invite.pass_hash,'hex'))))throw Error('房间密码不正确');
  }
  if((await tx.query("SELECT id FROM accounts WHERE id=$1 AND cooldown>now() AND $2 IN ('够级','保皇')",[id,invite.variant])).rows.length)throw Error('团队场退出冷却中');
  await tx.query('INSERT INTO guests VALUES($1,$2)',[id,invite.id]);
  await tx.query('UPDATE accounts SET waiting=false,room=null WHERE id=$1',[id]);
  const users=(await tx.query<RegionalUser>('SELECT a.* FROM guests g JOIN accounts a ON g.actor=a.id WHERE g.invite=$1 ORDER BY (a.id=$2) DESC,a.id FOR UPDATE',[invite.id,invite.owner])).rows;
  if(users.length===(invite.variant==='保皇'?5:invite.variant==='够级'?6:4)){
    await startRegional(tx,users,invite.variant,false,level,0,true,invite.turn_seconds);await close(tx,invite,false);
  }
}
