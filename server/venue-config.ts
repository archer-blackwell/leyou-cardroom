import type {Transaction} from '@electric-sql/pglite';
import {goods} from './shop-defaults.ts';

const rarities=['普通','珍品','极品'];
export type CatalogItem=(typeof goods)[number]&{enabled:boolean};
interface Prize {sku:string;quantity:number;weight:number;rarity:string}
export interface VenueConfig {
  version:number;catalog:CatalogItem[];adFreeCatalogPrice?:boolean;
  fortune:{enabled:boolean;prizes:Prize[]};
  broadcast:{enabled:boolean;rarities:string[];template:string;repeats:number;intervalSeconds:number};
}
function defaults():VenueConfig {
  return {version:0,catalog:goods.map(item=>({...item,enabled:true})),
    fortune:{enabled:true,prizes:[{sku:'points',quantity:10,weight:8500,rarity:'普通'},
      {sku:'makeup',quantity:1,weight:1400,rarity:'珍品'},{sku:'frame',quantity:1,weight:100,rarity:'极品'}]},
    broadcast:{enabled:true,rarities:['极品'],template:'{玩家}求得福签，获赠{奖品} × {数量}',repeats:1,intervalSeconds:30}};
}
export async function venueConfig(tx:Transaction):Promise<VenueConfig>{
  const {rows:[r]}=await tx.query<{version:number;body:VenueConfig}>('SELECT version,body FROM venue_config WHERE id=1');
  if(!r)return defaults();
  const catalog=goods.map(item=>r.body.catalog.find(c=>c.sku===item.sku)??{...item,enabled:true});
  return {...r.body,catalog,version:r.version,adFreeCatalogPrice:r.body.catalog.some(c=>c.sku==='ad-free')};
}
const integer=(n:unknown,min:number,max:number)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;
export async function saveVenueConfig(tx:Transaction,v:VenueConfig){
  if(!v||!integer(v.version,0,2147483646)||!Array.isArray(v.catalog)||v.catalog.length!==goods.length)throw Error('商品目录无效，请刷新页面');
  const catalog=goods.map(base=>{
    const row=v.catalog.find(r=>r?.sku===base.sku);
    if(!row||typeof row.enabled!=='boolean'||typeof row.name!=='string'||!row.name.trim()||row.name.length>24||
        !integer(row.coinPrice,1,100000)||(row.price!==null&&!integer(row.price,1,10000000))||(base.price===null&&row.price!==null))
      throw Error('请检查商品名、售价和上架状态');
    return {...base,name:row.name.trim(),enabled:row.enabled,price:row.price,coinPrice:row.coinPrice};
  });
  const f=v.fortune,b=v.broadcast,allowed=['coins','points',...goods.map(x=>x.sku)];
  if(typeof f?.enabled!=='boolean'||!Array.isArray(f.prizes)||!f.prizes.length||f.prizes.length>24||
    f.prizes.some(r=>!r||!allowed.includes(r.sku)||!integer(r.weight,1,10000)||!integer(r.quantity,1,10000)||!rarities.includes(r.rarity))||
    f.prizes.reduce((n,r)=>n+r.weight,0)!==10000)throw Error('奖池必须有有效奖品且概率合计 100%');
  if(typeof b?.enabled!=='boolean'||!Array.isArray(b.rarities)||b.rarities.some(r=>!rarities.includes(r))||
    !integer(b.repeats,1,2)||!integer(b.intervalSeconds,1,86400)||typeof b.template!=='string'||!b.template.trim()||b.template.length>80||
    /[{}]/.test(b.template.replace(/\{(玩家|奖品|数量)\}/g,'')))throw Error('请检查通告条件、文案和频次');
  const body={catalog,fortune:{enabled:f.enabled,prizes:f.prizes.map(({sku,quantity,weight,rarity})=>({sku,quantity,weight,rarity}))},
    broadcast:{enabled:b.enabled,rarities:[...new Set(b.rarities)],template:b.template.trim(),repeats:b.repeats,intervalSeconds:b.intervalSeconds}};
  const result=v.version===0?await tx.query('INSERT INTO venue_config VALUES(1,1,$1) ON CONFLICT DO NOTHING RETURNING version',[JSON.stringify(body)]):
    await tx.query('UPDATE venue_config SET body=$1,version=version+1 WHERE id=1 AND version=$2 RETURNING version',[JSON.stringify(body),v.version]);
  if(!result.rows.length)throw Error('配置已被其他人更新，请刷新后再保存');
}
