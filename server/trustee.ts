import type {Transaction} from '@electric-sql/pglite';
import {defaultEconomy,economyFor,type Economy} from './economy.ts';

export type TrustRules=Pick<Economy,'trustSeconds'|'trustWinPercent'>;
export async function captureTrustRules(tx:Transaction,channel:string):Promise<TrustRules>{
  const {trustSeconds,trustWinPercent}=await economyFor(tx,channel);
  return {trustSeconds,trustWinPercent};
}

export function trustDeadline(since:number|undefined,seen:Date|undefined,rules:Partial<TrustRules>|null,now:number){
  const offlineAt=seen&&seen.getTime()+30_000;
  const start=Math.min(since??Infinity,offlineAt&&offlineAt<=now?offlineAt:Infinity);
  return Number.isFinite(start)?start+(rules?.trustSeconds??defaultEconomy.trustSeconds)*1000:null;
}

export async function winPercents(tx:Transaction,r:{id:string;seats:string[];game:{trustSince?:Record<number,number>};terms:Partial<TrustRules>|null}){
  const {rows}=await tx.query<{id:string;seen:Date}>('SELECT id,seen FROM accounts WHERE room=$1',[r.id]);
  const seen=new Map(rows.map(p=>[p.id,p.seen]));
  const now=Date.now();
  return r.seats.map((id,i)=>{
    const deadline=trustDeadline(r.game.trustSince?.[i],seen.get(id),r.terms,now);
    return deadline!==null&&now>=deadline?(r.terms?.trustWinPercent??defaultEconomy.trustWinPercent):100;
  });
}
export const trustPayout=(coins:number,percent=100)=>coins>0?Math.floor(coins*percent/100):coins;
