import type {Transaction} from '@electric-sql/pglite';

export const defaultEconomy={
  openingPoints:100,exchangeRate:100,exchangeMinimum:1,bankruptcyThreshold:1,
  adCoins:1,adPoints:10,bankruptcyAdCoins:1,makeupCost:50,
  signinCoins:[1,2,1,2,3,2,10],signinPoints:[10,10,20,20,20,30,50],
  trustSeconds:15,trustWinPercent:50,
  tiers:[{name:'听雨茶席',base:1,minimum:1,fee:0},{name:'品茗茶席',base:5,minimum:5,fee:0},{name:'斗茶茶席',base:20,minimum:20,fee:0},{name:'问鼎茶席',base:50,minimum:50,fee:0}],
  adFreePrice:30,adFreeDays:7,adFreeDaily:3,vipThreshold:100,premiumRoomCost:2
};
export type Economy=typeof defaultEconomy;
export type Venue=Economy['tiers'][number];
export const economySchema=`
 CREATE TABLE IF NOT EXISTS material_config(id int PRIMARY KEY CHECK(id=1),version int NOT NULL,body jsonb NOT NULL);
 CREATE TABLE IF NOT EXISTS venue_config(id int PRIMARY KEY CHECK(id=1),version int NOT NULL,body jsonb NOT NULL);
 CREATE TABLE IF NOT EXISTS economy_policies(channel text PRIMARY KEY REFERENCES channel_limits,config jsonb NOT NULL DEFAULT '{}');
 ALTER TABLE accounts ADD COLUMN IF NOT EXISTS ad_free_until timestamptz;
 CREATE TABLE IF NOT EXISTS fund_injections(operator text,request text,amount int NOT NULL CHECK(amount>0),note text NOT NULL,at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(operator,request));
 WITH migrated AS (INSERT INTO ops_schema_versions VALUES('weekly-signin-markers') ON CONFLICT DO NOTHING RETURNING id)
 INSERT INTO ledger(actor,kind,ref,coins,day)
 SELECT actor,'signin-week',day::text,0,day FROM ledger WHERE kind='signin' AND coins>=1200 AND EXISTS(SELECT 1 FROM migrated) ON CONFLICT DO NOTHING;
 CREATE INDEX IF NOT EXISTS economy_ledger_actor_kind ON ledger(actor,kind);
`;
function validInt(n:unknown,min:number,max=100000):n is number{return typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;}
export async function economyFor(tx:Transaction,channel:string):Promise<Economy>{
  const {rows}=await tx.query<{config:Partial<Economy>|null}>('SELECT p.config FROM channel_limits l LEFT JOIN economy_policies p USING(channel) WHERE l.channel=$1',[channel]);
  if(!rows.length)throw Error('渠道无效');
  const policy={...defaultEconomy,...rows[0].config};
  policy.tiers=policy.tiers.map((t,i)=>t.name===['初级','中级','高级'][i]||t.name===['竹韵茶席','雅致茶席','尊享茶席'][i]?{...t,name:defaultEconomy.tiers[i].name}:t);
  if(policy.tiers.length===3){
    const last=policy.tiers[2];
    policy.tiers.push({...defaultEconomy.tiers[3],base:Math.max(50,last.base),minimum:Math.max(50,last.minimum)});
  }
  return policy;
}
export async function accountEconomy(tx:Transaction,id:string){
  const {rows:[a]}=await tx.query<{channel:string}>('SELECT channel FROM accounts WHERE id=$1',[id]);
  return economyFor(tx,a.channel);
}
export async function setEconomy(tx:Transaction,channel:string,patch:Partial<Economy>){
  if(!patch||typeof patch!=='object'||Array.isArray(patch))throw Error('经济配置无效');
  for(const [key,value] of Object.entries(patch)){
    if(key==='exchangeRate'&&value!==100)throw Error('兑换比例固定为 1:100');
    if(!Object.hasOwn(defaultEconomy,key))throw Error('经济配置项无效');
    if(key==='signinCoins'||key==='signinPoints'){
      if(!Array.isArray(value)||value.length!==7||!value.every(v=>validInt(v,0)))throw Error('请填写七天的签到奖励');
    }else if(key==='tiers'){
      const levels=patch.tiers;
      if(!Array.isArray(levels)||![3,4].includes(levels.length)||levels.some((v,i)=>!v||typeof v.name!=='string'||!v.name.trim()||v.name.length>12||!validInt(v.base,1)||!validInt(v.minimum,v.base)||!validInt(v.fee,0,v.minimum-1)||i>0&&(v.base<levels[i-1].base||v.minimum<levels[i-1].minimum)))throw Error('场次底注、本金或台费无效');
    }else if(key==='trustSeconds'||key==='trustWinPercent'){
      if(!validInt(value,key==='trustSeconds'?1:0,key==='trustSeconds'?3600:100))throw Error('托管配置超出范围');
    }else if(!validInt(value,['exchangeRate','exchangeMinimum','bankruptcyThreshold','vipThreshold','adFreeDays','adFreePrice','premiumRoomCost'].includes(key)?1:0,key==='bankruptcyAdCoins'?2:100000))throw Error('经济配置数值无效');
  }
  await economyFor(tx,channel);
  await tx.query('INSERT INTO economy_policies VALUES($1,$2) ON CONFLICT(channel) DO UPDATE SET config=economy_policies.config||excluded.config',[channel,JSON.stringify(patch)]);
  return economyFor(tx,channel);
}
export async function fundState(tx:Transaction){
  const {rows:[state]}=await tx.query<{balance:number;injected:number}>(`SELECT coins balance,(SELECT COALESCE(sum(amount),0)::float8 FROM fund_injections) injected FROM fund WHERE id=1`);
  return state;
}
export async function injectFund(tx:Transaction,operator:string,request:string,amount:number,note:string){
  if(!validInt(amount,1,100000000)||!operator?.trim()||!request?.trim()||typeof note!=='string'||!note.trim()||note.length>200)throw Error('请填写有效的注资金额和说明');
  const fresh=await tx.query('INSERT INTO fund_injections(operator,request,amount,note) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING amount',[operator,request,amount,note]);
  if(fresh.rows.length)await tx.query('UPDATE fund SET coins=coins+$1 WHERE id=1',[amount]);
  else if(!(await tx.query('SELECT 1 FROM fund_injections WHERE operator=$1 AND request=$2 AND amount=$3 AND note=$4',[operator,request,amount,note])).rows.length)throw Error('注资操作编号冲突');
  return fundState(tx);
}
export async function giveItem(tx:Transaction,id:string,sku:string,qty=1){
  await tx.query('INSERT INTO inventory VALUES($1,$2,$3) ON CONFLICT(actor,sku) DO UPDATE SET qty=inventory.qty+excluded.qty',[id,sku,qty]);
}
export async function spendCoins(tx:Transaction,id:string,kind:string,ref:string,coins:number,points=0){
  const paid=await tx.query('UPDATE accounts SET coins=coins-$2,points=points+$3 WHERE id=$1 AND coins>=$2 RETURNING id',[id,coins,points]);
  if(!paid.rows.length)throw Error('金元宝还不够');
  await tx.query('UPDATE fund SET coins=coins+$1 WHERE id=1',[coins]);
  await tx.query('INSERT INTO ledger(actor,kind,ref,coins,points) VALUES($1,$2,$3,$4,$5)',[id,kind,ref,-coins,points]);
}
export async function hasRecharged(tx:Transaction,id:string){
  const {rows}=await tx.query("SELECT 1 FROM ledger WHERE actor=$1 AND kind='gift' UNION ALL SELECT 1 FROM payment_receipts WHERE actor=$1 AND NOT simulated LIMIT 1",[id]);
  return rows.length>0;
}
export async function perksFor(tx:Transaction,id:string,policy:Economy){
  const {rows:[p]}=await tx.query<{recharged:boolean;until:Date|null;spent:number;skipped:number;ads:number;high:number;limit:number}>(`SELECT a.ad_free_until until,l.ad_limit AS limit,
   (EXISTS(SELECT 1 FROM ledger WHERE actor=a.id AND kind='gift') OR EXISTS(SELECT 1 FROM payment_receipts WHERE actor=a.id AND NOT simulated)) recharged,
   (SELECT coalesce(sum(-f.coins),0)::int FROM ledger f WHERE f.actor=a.id AND (f.kind IN ('exchange','ad-free','admit') OR f.kind LIKE 'shop-%' OR (f.kind='premium-hold' AND EXISTS(SELECT 1 FROM ledger x WHERE x.actor=f.actor AND x.ref=f.ref AND x.kind='premium-open')))) spent,
   (SELECT count(*)::int FROM ledger WHERE actor=a.id AND kind='ad' AND ref LIKE 'skip:%' AND day=(now() AT TIME ZONE 'Asia/Shanghai')::date) skipped,
   (SELECT count(*)::int FROM ledger WHERE actor=a.id AND kind='ad' AND day=(now() AT TIME ZONE 'Asia/Shanghai')::date) ads,
   coalesce((SELECT qty FROM inventory WHERE actor=a.id AND sku='high-ticket'),0) high
   FROM accounts a JOIN channel_limits l USING(channel) WHERE id=$1`,[id]);
  const active=p.until&&p.until.getTime()>Date.now();
  if(p.spent>=policy.vipThreshold)await tx.query("INSERT INTO inventory VALUES($1,'vip-bubble',1) ON CONFLICT DO NOTHING",[id]);
  return {recharged:p.recharged,adFreeUntil:p.until?.toISOString()??null,adFreeRemaining:active?Math.max(0,Math.min(policy.adFreeDaily-p.skipped,p.limit-p.ads)):0,
    spentCoins:p.spent,vip:p.spent>=policy.vipThreshold,highTickets:p.high};
}
export async function useHighTicket(tx:Transaction,id:string,room:string){
  const paid=await tx.query("UPDATE inventory SET qty=qty-1 WHERE actor=$1 AND sku='high-ticket' AND qty>0 RETURNING qty",[id]);
  if(paid.rows.length)await tx.query("INSERT INTO ledger(actor,kind,ref,coins) VALUES($1,'high-ticket-used',$2,0)",[id,room]);
  return paid.rows.length>0;
}
export async function exchange(tx:Transaction,id:string,amount:number,key:string,p:Economy){
  if(!validInt(amount,p.exchangeMinimum,Math.floor(2147483647/p.exchangeRate)))throw Error('请填写有效的兑换数量');
  await spendCoins(tx,id,'exchange',key,amount,amount*p.exchangeRate);
}
export async function adFree(tx:Transaction,id:string,key:string,p:Economy){
  await spendCoins(tx,id,'ad-free',key,p.adFreePrice);
  await extendAdFree(tx,id,p.adFreeDays);
}
export async function extendAdFree(tx:Transaction,id:string,days:number){
  await tx.query('UPDATE accounts SET ad_free_until=greatest(now(),coalesce(ad_free_until,now()))+make_interval(days=>$2) WHERE id=$1',[id,days]);
}
