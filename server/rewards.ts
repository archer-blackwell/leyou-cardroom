import {equipItem} from './outfit.ts';
import type {Transaction} from '@electric-sql/pglite';

import {giveItem,hasRecharged} from './economy.ts';

export async function reward(tx:Transaction,id:string){
  const {rows:[{day}]}=await tx.query<{day:string}>("SELECT to_char(now() AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AS day");
  if((await tx.query("SELECT 1 FROM ledger WHERE actor=$1 AND kind='gift'",[id])).rows.length)throw Error('已领取模拟礼包');
  if(process.env.NODE_ENV==='production')throw Error('请通过平台支付完成首充');
  await grant(tx,id,'gift',60,0,0,0,day);
  await giveItem(tx,id,'first-frame');await equipItem(tx,id,'first-frame',true);await giveItem(tx,id,'high-ticket',3);
}
export async function matchPoints(tx:Transaction,ids:string[],winners:boolean[]){
  for(const [i,id] of ids.entries()){
    const {rows:[day]}=await tx.query<{n:number;today:string}>(`SELECT COUNT(*)::int n,to_char(now() AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') today FROM ledger
      WHERE actor=$1 AND kind='settle' AND day=(now() AT TIME ZONE 'Asia/Shanghai')::date`,[id]);
    if(day.n===1||day.n===3){
      const paid=await hasRecharged(tx,id);
      const funded=paid&&(await tx.query('SELECT 1 FROM fund WHERE id=1 AND coins>=1 FOR UPDATE')).rows.length>0;
      await grant(tx,id,'task-'+day.n,funded?1:0,day.n===1?5:15,0,0,day.today);
    }
    if(winners[i] && !(await tx.query("SELECT 1 FROM ledger WHERE actor=$1 AND kind='first-win'",[id])).rows.length)
      await grant(tx,id,'first-win',0,10,0,0,'once');
  }
}
export async function grant(tx:Transaction,id:string,kind:string,coins:number,points:number,short:number,team:number,ref:string){
  const funds=await tx.query('UPDATE fund SET coins=coins-$1 WHERE id=1 AND coins>=$1 RETURNING id',[coins]);
  if(!funds.rows.length)throw Error('本地补给额度已用完');
  await tx.query('UPDATE accounts SET coins=coins+$1,points=points+$2,shorttickets=shorttickets+$3,teamtickets=teamtickets+$4 WHERE id=$5',[coins,points,short,team,id]);
  await tx.query('INSERT INTO ledger(actor,kind,coins,points,tickets,teamtickets,ref) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,kind,coins,points,short,team,ref]);
}
