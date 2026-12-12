import type {Transaction} from '@electric-sql/pglite';
import {grant} from './rewards.ts';
import {accountEconomy,giveItem,hasRecharged} from './economy.ts';

const dayMs=86400000;
const ordinal=(iso:string)=>Date.parse(iso+'T00:00:00Z')/dayMs;
const iso=(day:number)=>new Date(day*dayMs).toISOString().slice(0,10);

async function calendar(tx:Transaction,id:string){
  const policy=await accountEconomy(tx,id),makeupCost=policy.makeupCost;
  const paid=await hasRecharged(tx,id);
  const amount=(step:number)=>({coins:paid?policy.signinCoins[step-1]:0,points:policy.signinPoints[step-1]});
  const {rows:[meta]}=await tx.query<{today:string;first:string;week:string|null}>(`SELECT (now() AT TIME ZONE 'Asia/Shanghai')::date::text today,
    min(day) FILTER(WHERE kind IN ('opening','signin'))::text first,
    max(CASE WHEN kind='signin-week' THEN ref::date END)::text week
    FROM ledger WHERE actor=$1 AND kind IN ('opening','signin','signin-week')`,[id]);
  const now=ordinal(meta.today),lastWeek=meta.week?ordinal(meta.week):-Infinity;
  const {rows}=await tx.query<{day:string;coins:number;points:number}>(
    `SELECT s.day::text,(s.coins+coalesce(b.coins,0)) AS coins,(s.points+coalesce(b.points,0)) AS points FROM ledger s
    LEFT JOIN ledger b ON b.actor=s.actor AND b.kind='signin-week' AND b.ref=s.day::text
    WHERE s.actor=$1 AND s.kind='signin' AND s.day BETWEEN $2::date-13 AND $2::date`,[id,meta.today]);
  const signed=new Map(rows.map(r=>[ordinal(r.day),r]));
  const first=ordinal(meta.first||meta.today);
  const start=Math.max(now-6,first,lastWeek===now?now-6:lastWeek+1);
  function stepAt(day:number){
    if(day===lastWeek)return 7;
    let step=1;
    while(step<7&&day-step>lastWeek&&signed.has(day-step))step++;
    return step;
  }
  const signedToday=signed.has(now);
  const streak=signedToday?stepAt(now):signed.has(now-1)?stepAt(now-1)%7:0;
  const claimed=signed.get(now);
  const reward=claimed?{coins:claimed.coins,points:claimed.points}:amount(stepAt(now));
  const days=Array.from({length:7},(_,i)=>{
    const day=start+i,entry=signed.get(day);
    const status=entry?'signed':day===now?'today':day<now?'missed':'future';
    const preview=amount(day>now?(stepAt(now)-1+day-now)%7+1:stepAt(day));
    return {day:iso(day),status,...(entry?{coins:entry.coins,points:entry.points}:preview)};
  });
  return {view:{today:meta.today,signedToday,streak,days,reward,makeupCost},signed,lastWeek,now,step:stepAt(now),weekReward:amount(7)};
}
export async function checkInView(tx:Transaction,id:string){
  return (await calendar(tx,id)).view;
}
export async function signToday(tx:Transaction,id:string){
  const {view,step}=await calendar(tx,id);
  if(view.signedToday)throw Error('今天已签到');
  await grant(tx,id,'signin',view.reward.coins,view.reward.points,0,0,view.today);
  if(step===7){await grant(tx,id,'signin-week',0,0,0,0,view.today);await giveItem(tx,id,'style-trial');}
  await tx.query('UPDATE accounts SET streak=$2 WHERE id=$1',[id,step]);
}

export async function makeup(tx:Transaction,id:string,requested?:string,useCard?:boolean){
  const {view,signed,lastWeek,now,weekReward}=await calendar(tx,id),makeupCost=view.makeupCost;
  const date=requested??iso(now-1);
  const cell=view.days.find(d=>d.day===date);
  if(signed.has(ordinal(date)))throw Error(date===iso(now-1)?'昨天已经签过到了':'这一天已经签到了');
  if(!cell||cell.status!=='missed')throw Error('请选择本期漏签的一天');
  // Old clients sent only {kind:'makeup'} to redeem a stored voucher.
  if(useCard===undefined&&requested===undefined)
    useCard=(await tx.query("SELECT 1 FROM inventory WHERE actor=$1 AND sku='makeup' AND qty>0",[id])).rows.length>0;
  if(useCard){
    const used=await tx.query("UPDATE inventory SET qty=qty-1 WHERE actor=$1 AND sku='makeup' AND qty>0 RETURNING qty",[id]);
    if(!used.rows.length)throw Error('还没有补签卡');
  }else{
    const paid=await tx.query('UPDATE accounts SET points=points-$2 WHERE id=$1 AND points>=$2 RETURNING id',[id,makeupCost]);
    if(!paid.rows.length)throw Error('补签需要 '+makeupCost+' 积分');
    await tx.query("INSERT INTO ledger(actor,kind,ref,coins,points) VALUES($1,'makeup-charge',$2,0,$3)",[id,date,-makeupCost]);
  }
  await tx.query("INSERT INTO ledger(actor,kind,ref,coins,points,day) VALUES($1,'signin',$2::text,0,0,$2::text::date)",[id,date]);
  const restored=ordinal(date);
  signed.set(restored,{day:date,coins:0,points:0});
  // The seventh day may have already received a smaller award before the gap
  // was closed. Only pay the difference, once for this seven-day window.
  let run=0;
  for(let day=Math.max(now-13,lastWeek+1);day<=now;day++){
    run=signed.has(day)?run+1:0;
    if(run===7&&day>=restored&&day-6<=restored){
      const entry=signed.get(day)!;
      await grant(tx,id,'signin-week',Math.max(0,weekReward.coins-entry.coins),Math.max(0,weekReward.points-entry.points),0,0,iso(day));
      await giveItem(tx,id,'style-trial');break;
    }
  }
  const result=await checkInView(tx,id);
  await tx.query('UPDATE accounts SET streak=$2 WHERE id=$1',[id,result.streak]);
}
