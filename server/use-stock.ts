import {randomInt} from 'node:crypto';
import type {Transaction} from '@electric-sql/pglite';
import {deduct,library,type Drop} from './inventory.ts';
import {accountEconomy,extendAdFree,giveItem} from './economy.ts';
import {equipItem} from './outfit.ts';
import {grant} from './rewards.ts';
import {venueConfig} from './venue-config.ts';

export type ItemAction={kind:'useItem';sku:string;revision:number;text?:string};
export async function useStock(tx:Transaction,id:string,key:string,cmd:ItemAction){
  const c=await library(tx),i=c.items.find(x=>x.sku===cmd.sku);
  if(c.version!==cmd.revision||!i)throw Error('道具配置已更新，请重新查看');
  const {sku}=i;
  let awards:Drop[]=[];
  if(i.kind!=='item'){
    const reserve=i.rewards.find(r=>r.type==='coins')?.qty??0;
    if(reserve&&!(await tx.query('SELECT 1 FROM fund WHERE id=1 AND coins>=$1 FOR UPDATE',[reserve])).rows.length)throw Error('礼品暂未备齐，请稍后再试');
    await deduct(tx,id,sku,1);
    let n=randomInt(10000);
    awards=i.kind==='fixed'?i.rewards:[i.rewards.find(r=>(n-=r.weight)<0)!];
    const amount=(type:string)=>awards.find(r=>r.type===type)?.qty??0;
    await grant(tx,id,'package',amount('coins'),amount('points'),amount('shortticket'),amount('teamticket'),key);
    for(const r of awards){
      if(r.type==='ad-free')await extendAdFree(tx,id,(await accountEconomy(tx,id)).adFreeDays*r.qty);
      else if(!['coins','points','shortticket','teamticket'].includes(r.type))await giveItem(tx,id,r.type,r.qty);
    }
  }else if(sku==='porcelain-shard'){
    if((await tx.query("SELECT 1 FROM inventory WHERE actor=$1 AND sku='porcelain-board' AND qty>0",[id])).rows.length)throw Error('已拥有青花瓷棋盘');
    await deduct(tx,id,sku,10);await giveItem(tx,id,'porcelain-board');
    awards=[{type:'porcelain-board',qty:1,weight:10000}];
  }else if(sku==='style-trial'){
    if((await tx.query("SELECT 1 FROM inventory WHERE actor=$1 AND sku='rich-frame' AND qty>0",[id])).rows.length)throw Error('已拥有或正在体验此外观');
    await deduct(tx,id,sku,1);
    await giveItem(tx,id,'rich-frame');
    await tx.query("DELETE FROM item_lots WHERE actor=$1 AND sku='rich-frame'",[id]);
    await tx.query("INSERT INTO item_lots(actor,sku,qty,expires) VALUES($1,'rich-frame',1,now()+interval '3 days')",[id]);
    await equipItem(tx,id,'rich-frame',true);
  }else if(sku==='lucky-hand'){
    if(!(await tx.query('SELECT 1 FROM inventory WHERE actor=$1 AND sku=$2 AND qty>0',[id,sku])).rows.length)throw Error('没有可用手气卡');
    if(!(await tx.query('DELETE FROM hand_swap WHERE actor=$1 RETURNING actor',[id])).rows.length)await tx.query('INSERT INTO hand_swap VALUES($1)',[id]);
  }else if(sku==='horn'){
    const value=typeof cmd.text==='string'?cmd.text.trim().normalize('NFKC'):'';
    const normalized=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[\p{Z}\p{P}\p{C}]/gu,'');
    if(!normalized(value)||value.length>40||/[\p{C}<>]/u.test(value)||c.blockedWords.some(w=>normalized(value).includes(normalized(w))))throw Error('请调整喊话内容');
    const b=(await venueConfig(tx)).broadcast;
    if(!b.enabled)throw Error('全服通告暂未开放');
    await deduct(tx,id,sku,1);
    await tx.query('LOCK TABLE tea_notices IN SHARE ROW EXCLUSIVE MODE');
    await tx.query(`INSERT INTO tea_notices(starts,body,rarity)
       SELECT greatest(now(),max(starts+make_interval(secs=>greatest($1,12)))),$2,'喊话' FROM tea_notices`,[b.intervalSeconds,'茶友寄语 · '+value]);
  }else throw Error('请在对应场景使用');
  return awards;
}

// Draw again before the first snapshot. No player sees another seat's cards or changes a live hand.
export async function openingDeal<G>(tx:Transaction,ids:string[],deal:()=>G){
  let g=deal();
  for(const id of ids){
    if(!(await tx.query('DELETE FROM hand_swap WHERE actor=$1 RETURNING actor',[id])).rows.length)continue;
    const used=await tx.query("UPDATE inventory SET qty=qty-1 WHERE actor=$1 AND sku='lucky-hand' AND qty>0 RETURNING qty",[id]);
    if(used.rows.length)g=deal();
  }
  return g;
}
