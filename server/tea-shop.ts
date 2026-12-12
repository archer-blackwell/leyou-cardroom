import type {Transaction} from '@electric-sql/pglite';
import {equipItem} from './outfit.ts';
import {accountEconomy,adFree,giveItem,spendCoins,type Economy} from './economy.ts';
import {venueConfig,type VenueConfig} from './venue-config.ts';
export {goods} from './shop-defaults.ts';
export const shopSchema=`CREATE TABLE IF NOT EXISTS inventory(actor text,sku text,qty int NOT NULL CHECK(qty>=0), PRIMARY KEY(actor,sku));
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS voucher boolean NOT NULL DEFAULT false;`;

export function catalogFor(config:VenueConfig,p:Economy){
  return config.catalog.map(item=>item.sku==='ad-free'?{...item,
    name:item.name==='免广告通行证'?p.adFreeDays+'天免广告通行证':item.name,
    coinPrice:config.adFreeCatalogPrice?item.coinPrice:p.adFreePrice}:item);
}
export async function buy(tx:Transaction,id:string,sku:string,key:string,currency:'points'|'coins'='points',quote?:number){
  const config=await venueConfig(tx),policy=await accountEconomy(tx,id);
  const item=catalogFor(config,policy).find(p=>p.sku===sku&&p.enabled);if(!item)throw Error('商品已下架');
  if(quote!==undefined&&quote!==(currency==='coins'?item.coinPrice:item.price))throw Error('售价已调整，请重新确认');
  if(sku==='ad-free'){
    if(currency!=='coins')throw Error('免广告通行证请使用元宝购买');
    await adFree(tx,id,key,{...policy,adFreePrice:item.coinPrice});return;
  }
  const team=sku==='teamticket',ticket=team||sku==='shortticket';
  if(ticket){
    const {rows:[row]}=await tx.query<{n:number}>("SELECT count(*)::int n FROM ledger WHERE actor=$1 AND kind IN ($2,$3) AND day=(now() AT TIME ZONE 'Asia/Shanghai')::date",[id,sku,'shop-'+sku]);
    if(row.n>=(team?1:3))throw Error('今日兑换已达上限');
  }
  const owned=await tx.query('SELECT qty FROM inventory WHERE actor=$1 AND sku=$2 AND qty>0',[id,sku]);
  if(sku==='rich-frame'&&owned.rows.length&&(await tx.query("SELECT 1 FROM inventory i WHERE i.actor=$1 AND i.sku=$2 AND i.qty=(SELECT sum(qty) FROM item_lots WHERE actor=$1 AND sku=$2)",[id,sku])).rows.length){
    await tx.query('UPDATE inventory SET qty=0 WHERE actor=$1 AND sku=$2',[id,sku]);owned.rows.length=0;
  }
  if(item.group==='外观'&&owned.rows.length)throw Error('已拥有这件外观');
  if(currency==='coins')await spendCoins(tx,id,'shop-'+sku,key,item.coinPrice);
  else if(currency==='points'){
    if(item.price===null)throw Error('这件外观仅支持元宝购买');
    const paid=await tx.query('UPDATE accounts SET points=points-$2 WHERE id=$1 AND points>=$2 RETURNING id',[id,item.price]);
    if(!paid.rows.length)throw Error('积分还不够，请确认是否改用元宝');
    await tx.query('INSERT INTO ledger(actor,kind,ref,coins,points) VALUES($1,$2,$3,0,$4)',[id,'shop-'+sku,key,-item.price]);
  }else throw Error('请选择支付方式');
  if(ticket){
    await tx.query('UPDATE accounts SET shorttickets=shorttickets+$2,teamtickets=teamtickets+$3 WHERE id=$1',[id,Number(!team),Number(team)]);
    await tx.query('UPDATE ledger SET tickets=$2,teamtickets=$3 WHERE actor=$1 AND kind=$4 AND ref=$5',[id,Number(!team),Number(team),'shop-'+sku,key]);
  }else{
    await giveItem(tx,id,sku);
    if(item.group==='外观')await equipItem(tx,id,sku,true);
  }
}
