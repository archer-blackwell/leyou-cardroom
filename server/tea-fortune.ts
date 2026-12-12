import type {Transaction} from '@electric-sql/pglite';
import {randomInt} from 'node:crypto';
import {accountEconomy,extendAdFree,giveItem} from './economy.ts';
import {grant} from './rewards.ts';
import {venueConfig,type VenueConfig} from './venue-config.ts';

export const fortuneSchema=`
CREATE TABLE IF NOT EXISTS fortune_draws(actor text NOT NULL,day date NOT NULL,prize jsonb NOT NULL,PRIMARY KEY(actor,day));
CREATE TABLE IF NOT EXISTS tea_notices(id bigserial PRIMARY KEY,starts timestamptz NOT NULL,body text NOT NULL,rarity text NOT NULL);
CREATE INDEX IF NOT EXISTS tea_notice_start ON tea_notices(starts);`;
const today="(now() AT TIME ZONE 'Asia/Shanghai')::date";
const systemNames:Record<string,string>={coins:'金元宝',points:'乐悠积分'};

export async function consumeItem(tx:Transaction,id:string,sku:string){
  const used=await tx.query('UPDATE inventory SET qty=qty-1 WHERE actor=$1 AND sku=$2 AND qty>0 RETURNING qty',[id,sku]);
  if(!used.rows.length)throw Error('道具数量不足');
}

export async function fortuneView(tx:Transaction,id:string,config:VenueConfig){
  const f=config.fortune, b=config.broadcast;
  const calendar=await tx.query<{prize:{name:string;quantity:number}}>('SELECT prize FROM fortune_draws WHERE actor=$1 AND day='+today,[id]);
  const prizes=f.enabled?f.prizes.map(p=>({...p,name:systemNames[p.sku]??config.catalog.find(c=>c.sku===p.sku)!.name})):[];
  const notices=b.enabled?(await tx.query<{id:string;body:string}>(`SELECT id::text,body FROM tea_notices
    WHERE starts<=now() AND starts>now()-interval '2 minutes' AND (rarity=ANY($1::text[]) OR rarity='喊话') ORDER BY starts DESC,id DESC LIMIT 8`,[b.rarities])).rows.reverse():[];
  return {enabled:f.enabled,prizes,today:calendar.rows[0]?.prize??null,notices,repeats:b.repeats,intervalSeconds:b.intervalSeconds,version:config.version};
}

export async function drawFortune(tx:Transaction,id:string,revision:number){
  const config=await venueConfig(tx),{fortune:f,broadcast:b}=config;
  if(!f.enabled)throw Error('福签暂未开放');
  if(config.version!==revision)throw Error('奖池已更新，请查看最新掉率');
  const existing=await tx.query('SELECT 1 FROM fortune_draws WHERE actor=$1 AND day='+today,[id]);
  if(existing.rows.length)throw Error('今日福签已领取');
  // Check the entire coin prize budget before drawing so that rejection cannot bias the advertised odds.
  const reserve=Math.max(0,...f.prizes.filter(p=>p.sku==='coins').map(p=>p.quantity));
  if(reserve&&!(await tx.query('SELECT 1 FROM fund WHERE id=1 AND coins>=$1 FOR UPDATE',[reserve])).rows.length)throw Error('今日福签暂歇');
  let n=randomInt(10000);
  const reward=f.prizes.find(p=>(n-=p.weight)<0)!;
  const {sku,quantity,rarity}=reward,name=systemNames[sku]??config.catalog.find(c=>c.sku===sku)!.name;
  const receipt=await tx.query<{day:string}>('INSERT INTO fortune_draws VALUES($1,'+today+',$2) ON CONFLICT DO NOTHING RETURNING day::text',[id,JSON.stringify({name,quantity,sku,rarity})]);
  if(!receipt.rows.length)throw Error('今日福签已领取');
  const short=sku==='shortticket',team=sku==='teamticket';
  await grant(tx,id,'fortune',sku==='coins'?quantity:0,sku==='points'?quantity:0,short?quantity:0,team?quantity:0,receipt.rows[0].day);
  if(sku==='ad-free')await extendAdFree(tx,id,(await accountEconomy(tx,id)).adFreeDays*quantity);
  else if(!systemNames[sku]&&!short&&!team)await giveItem(tx,id,sku,quantity);
  if(b.enabled&&b.rarities.includes(rarity)){
    const {rows:[a]}=await tx.query<{name:string}>('SELECT nickname AS name FROM accounts WHERE id=$1',[id]);
    const terms:Record<string,string>={'玩家':a?.name||'茶友','奖品':name,'数量':String(quantity)};
    const body=b.template.replace(/\{(玩家|奖品|数量)\}/g,(_,k:string)=>terms[k]);
    await tx.query('LOCK TABLE tea_notices IN SHARE ROW EXCLUSIVE MODE');
    // Reserve enough airtime for the preceding item on a wide phone, even for a one-second operator interval.
    await tx.query(`INSERT INTO tea_notices(starts,body,rarity)
      SELECT greatest(now(),max(starts+make_interval(secs=>greatest($1,(8+char_length(body)*0.25)*$4)))),$2,$3
      FROM tea_notices`,[b.intervalSeconds,body,rarity,b.repeats]);
  }
}

export async function settlementPerks(tx:Transaction,id:string,room:string){
  const {rows:[p]}=await tx.query<{loss:number;refunded:number;double:number}>(`SELECT
    coalesce(max(-coins) FILTER(WHERE kind='settle' AND coins<0),0) loss,
    coalesce(max(coins) FILTER(WHERE kind='loss-waiver'),0) refunded,
    coalesce(max(coins) FILTER(WHERE kind='double-win'),0) "double"
    FROM ledger WHERE actor=$1 AND ref=$2 AND kind IN ('settle','loss-waiver','double-win')`,[id,room]);
  return p;
}
export async function reimburseLoss(tx:Transaction,id:string,room:string){
  const p=await settlementPerks(tx,id,room);
  if(p.refunded)throw Error('本局已免扣');
  if(!p.loss)throw Error('本局没有可免除的输款');
  await consumeItem(tx,id,'loss-waiver');
  await grant(tx,id,'loss-waiver',p.loss,0,0,0,room);
}

export async function doubleWins(tx:Transaction,room:string){
  const {rows}=await tx.query<{actor:string;coins:number}>(`SELECT l.actor,l.coins FROM ledger l JOIN inventory i
    ON i.actor=l.actor AND i.sku='double-win' AND i.qty>0 WHERE l.ref=$1 AND l.kind='settle' AND l.coins>0
    AND NOT EXISTS(SELECT 1 FROM ledger x WHERE x.actor=l.actor AND x.ref=l.ref AND x.kind='double-win') ORDER BY l.actor`,[room]);
  for(const row of rows){
    const covered=await tx.query('SELECT 1 FROM fund WHERE id=1 AND coins>=$1 FOR UPDATE',[row.coins]);
    if(!covered.rows.length)continue;
    await consumeItem(tx,row.actor,'double-win');
    await grant(tx,row.actor,'double-win',row.coins,0,0,0,room);
  }
}
