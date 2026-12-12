import {openingDeal} from './use-stock.ts';
import {captureTrustRules,trustPayout} from './trustee.ts';
import { randomUUID } from 'node:crypto';
import type { Transaction } from '@electric-sql/pglite';
import { variants, seatCount, carryTribute, regionalDeal, isTiles, isTeam, won, type Regional } from './regional.ts';
import {useHighTicket,type Venue} from './economy.ts';
export type RegionalUser={id:string;channel:string;tier?:number;spendable?:number;coins:number;teamtickets:number;shorttickets:number;useticket?:boolean;lastgouji?:string};

export async function arrange(tx:Transaction, id:string, variant:string, practice:boolean, level:Venue,useTicket=false,tier=0){
  const minimum=level.minimum;
  if(!variants.includes(variant))throw Error('未知玩法');
  const n=seatCount(variant);
  const user=(await tx.query<RegionalUser>('SELECT *,coins-room_commitment(id) spendable FROM accounts WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!practice && (user.spendable??user.coins)<minimum)throw Error('请先补给');
  let players=[user];
  if(!practice){
    const high=useTicket&&tier===2&&(await tx.query("SELECT 1 FROM inventory WHERE actor=$1 AND sku='high-ticket' AND qty>0",[id])).rows.length>0;
    if(!high&&isTeam(variant)&&!user.teamtickets)throw Error('请先在积分商城兑换团队体验券');
    if(useTicket&&!high&&!isTeam(variant)&&!user.shorttickets)throw Error('短局场次券不足');
    await tx.query('UPDATE accounts SET room=null,waiting=true,queue=$2,useticket=$3,tier=$4,queued_at=CASE WHEN waiting AND queue=$2 AND tier=$4 THEN queued_at ELSE now() END WHERE id=$1',[id,variant,useTicket,tier]);
    players=(await tx.query<RegionalUser>('SELECT *,coins-room_commitment(id) spendable FROM accounts WHERE waiting AND queue=$1 AND coins-room_commitment(id) >= $2 AND tier=$4 AND channel=$5 ORDER BY queued_at,id LIMIT $3 FOR UPDATE',[variant,minimum,n,tier,user.channel])).rows;
    if(players.length<n)return;
  }
  await startRegional(tx,players,variant,practice,level,tier);
}
export async function startRegional(tx:Transaction,players:RegionalUser[],variant:string,practice:boolean,level:Venue,tier:number,social=false,turnSeconds=15){
  const {base,minimum,fee:tableFee}=level;
  const charged:number[]=[];
  const g=variant==='跑得快'?await openingDeal(tx,players.map(p=>p.id),()=>regionalDeal(variant)):regionalDeal(variant),rid=randomUUID();
  const seats=g.hands.map((_,i)=>players[i]?.id || 'bot'+i),opening:number[]=[];
  if(variant==='够级'&&players[0].lastgouji&&players.every(p=>p.lastgouji===players[0].lastgouji)){
    const prev=(await tx.query<{seats:string[];game:Regional}>('SELECT seats,game FROM rooms WHERE id=$1',[players[0].lastgouji])).rows[0];
    if(prev && prev.game.phase==='done' && prev.seats.length===seats.length && prev.seats.every(id=>seats.includes(id))){
      seats.splice(0,seats.length,...prev.seats);
      players=[...players].sort((a,b)=>seats.indexOf(a.id)-seats.indexOf(b.id));
      carryTribute(g,prev.game,true);
    }
  }
  for(const p of players){
    const high=!social&&!practice&&p.useticket===true&&p.tier===2&&await useHighTicket(tx,p.id,rid);
    const team=Number(!social&&!practice&&!high&&isTeam(variant));
    const short=Number(!social&&!practice&&!high&&!team&&p.useticket===true);
    const fee=!social&&!practice&&!high&&!short?tableFee:0;
    const row=await tx.query('UPDATE accounts SET coins=coins-$1,teamtickets=teamtickets-$2,shorttickets=shorttickets-$3,room=$4,waiting=false WHERE id=$5 AND coins >= $6 AND teamtickets >= $2 AND shorttickets >= $3 RETURNING id',[fee,team,short,rid,p.id,practice||social?0:Math.max(fee,base)]);
    if(variant==='够级')await tx.query('UPDATE accounts SET lastgouji=$1 WHERE id=$2',[rid,p.id]);
    if(!row.rows.length)throw Error('场次资格已变化');
    if(fee||team||short){
      await tx.query("INSERT INTO ledger(actor,kind,coins,ref,tickets,teamtickets) VALUES($1,'admit',$2,$3,$4,$5)",[p.id,-fee,rid,-short,-team]);
      await tx.query('UPDATE fund SET coins=coins+$1 WHERE id=1',[fee]);
    }
    charged.push(fee);opening.push((p.spendable??p.coins)-fee);
  }
  await tx.query('INSERT INTO rooms(id,seats,opening,game,practice,terms,deadline) VALUES($1,$2,$3,$4,$5,$6,now()+make_interval(secs=>$7))',
    [rid,JSON.stringify(seats),JSON.stringify(opening),JSON.stringify(g),practice,JSON.stringify({...await captureTrustRules(tx,players[0].channel),social,base,tier,tierName:level.name,minimum,charged,fee:tableFee,turnSeconds,version:1}),turnSeconds]);
}
export async function regionalPayout(tx:Transaction,g:Regional,ids:string[],opening:number[],base:number,rid:string,percent:number[]=[]){
  const winners=ids.map((_,i)=>i).filter(i=>won(g,i));
  const amounts=ids.map(()=>0),theory=ids.map(()=>0);
  if(!isTiles(g.variant)&&winners.length&&winners.length<ids.length){
    const theoreticalPool=base*(ids.length-winners.length);
    ids.forEach((_,i)=>{theory[i]=-base;});
    winners.forEach((seat,i)=>{theory[seat]=Math.floor(theoreticalPool/winners.length)+Number(i<theoreticalPool%winners.length);});
    let pool=0;
    ids.forEach((_,i)=>{if(!winners.includes(i)){amounts[i]=-Math.min(base,opening[i]);pool-=amounts[i];}});
    winners.forEach((seat,i)=>{amounts[seat]=Math.floor(pool/winners.length)+Number(i<pool%winners.length);});
  }
  const trustWithheld=amounts.map((gross,i)=>gross-trustPayout(gross,percent[i]));
  const burned=trustWithheld.reduce((sum,amount)=>sum+amount,0);
  if(burned)await tx.query("INSERT INTO ledger(actor,kind,coins,ref) VALUES('sink','burn',$1,$2)",[burned,rid]);
  for(const [i,id] of ids.entries()){
    amounts[i]-=trustWithheld[i];
    await tx.query('UPDATE accounts SET coins=coins+$1 WHERE id=$2',[amounts[i],id]);
    await tx.query("INSERT INTO ledger(actor,kind,coins,ref) VALUES($1,'settle',$2,$3)",[id,amounts[i],rid]);
  }
  return {amounts,theory,trustWithheld,burned};
}
