import type {Transaction} from '@electric-sql/pglite';
import {goods} from './shop-defaults.ts';

export type Drop={type:string;qty:number;weight:number};
export type Definition={sku:string;name:string;icon:string;color:string;description:string;stackable:boolean;
  category:'buff'|'right'|'gift'|'style'|'fragment';days:number;kind:'item'|'random'|'fixed';rewards:Drop[]};
export type Library={items:Definition[];version:number;blockedWords:string[];adMode:'skip'|'extra'};
function item(sku:string,name:string,category:Definition['category'],icon=sku,description='',days=0):Definition{
  return {sku,name,description,icon,days,category,stackable:category!=='style',color:category==='style'?'#945718':'#195D51',kind:'item',rewards:[]};
}
const extras=[
  item('first-frame','首充限定头像框','style','frame'),item('vip-bubble','贵宾气泡','style','bubble'),
  item('style-trial','富甲一方体验卡','right','rich-frame','使用后可佩戴三天'),
  item('high-ticket','高级场体验券','right','ticket'),item('lucky-hand','手气卡','buff','dice','下一局发牌前换手一次，仅斗地主、跑得快'),
  item('counter-round','记牌器 · 单局','buff','back','记牌辅助道具图鉴'),item('counter-day','记牌器 · 一天','buff','back','记牌辅助道具图鉴',1),
  item('horn','小喇叭','right','horn','向全服茶友发送一句问候'),
  item('porcelain-shard','青花瓷棋盘碎片','fragment','shard','集齐 10 枚合成青花瓷棋盘'),
  item('porcelain-board','青花瓷棋盘','style','marble-board'),
  {...item('pouch','锦绣福袋','gift','pouch'),kind:'random' as const,rewards:[{type:'points',qty:20,weight:6500},{type:'coins',qty:1,weight:1000},{type:'porcelain-shard',qty:2,weight:2500}]},
  {...item('welcome-box','新手礼盒','gift','chest'),kind:'fixed' as const,rewards:[{type:'counter-round',qty:1,weight:10000},{type:'lucky-hand',qty:1,weight:10000}]},
  {...item('festival-box','节日礼盒','gift','open'),kind:'fixed' as const,rewards:[{type:'pouch',qty:1,weight:10000},{type:'porcelain-shard',qty:3,weight:10000}]}
];
const builtins=[...goods.map(g=>item(g.sku,g.name,g.group==='外观'?'style':['loss-waiver','double-win'].includes(g.sku)?'buff':'right')),...extras];
const defaults:Library={version:0,items:builtins,blockedWords:['代充','赌博','提现'],adMode:'skip'};
export async function library(tx:Transaction):Promise<Library>{
  const {rows:[r]}=await tx.query<{version:number;body:Library}>('SELECT * FROM item_config WHERE id=1');
  return {...r.body,version:r.version};
}
const int=(n:number,min:number,max:number)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const str=(s:string,n:number)=>typeof s==='string'&&s.length<=n;
// Follow nested gifts when enforcing coin-grant permissions.
export function coinRewards(items:Definition[]){
  const catalog=new Map(items.map(i=>[i.sku,i])),checked=new Set<string>(),path=new Set<string>(),coins=new Set(['coins']);
  function visit(sku:string){
    if(checked.has(sku))return;
    if(path.has(sku))throw Error('礼包不能循环发放');
    path.add(sku);
    for(const reward of catalog.get(sku)?.rewards??[]){
      visit(reward.type);
      if(coins.has(reward.type))coins.add(sku);
    }
    path.delete(sku);checked.add(sku);
  }
  catalog.forEach(i=>visit(i.sku));
  return coins;
}

// Returns whether this staged edit requires supervisor verification before commit.
export async function saveLibrary(tx:Transaction,c:Library){
  if(!c||!int(c.version,0,2147483646)||!['skip','extra'].includes(c.adMode)||!Array.isArray(c.blockedWords)||
     c.blockedWords.length>500||c.blockedWords.some(w=>!str(w,40)||!w.trim())||!Array.isArray(c.items)||c.items.length>300)throw Error('请核对道具配置');
  const before=await library(tx),skus=new Set(c.items.map(i=>i?.sku));
  if(skus.size!==c.items.length||before.items.some(i=>!skus.has(i.sku)))throw Error('道具编号不能重复或移除');
  for(const i of c.items){
    if(!i||!str(i.sku,48)||!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(i.sku)||['coins','points','constructor','prototype'].includes(i.sku)||
       !str(i.name,32)||!i.name.trim()||!str(i.description,200)||!str(i.icon,100)||!/^[-\w]+$/.test(i.icon)||!str(i.color,7)||!/^#[\da-f]{6}$/i.test(i.color)||
       !['buff','right','style','gift','fragment'].includes(i.category)||!int(i.days,0,3650)||typeof i.stackable!=='boolean'||
       !['fixed','random','item'].includes(i.kind)||!Array.isArray(i.rewards)||i.rewards.length>24)throw Error('道具字段无效');
    if((i.kind==='item')!==(!i.rewards.length)||builtins.some(b=>b.sku===i.sku&&b.kind==='item'&&i.kind!=='item')||
       new Set(i.rewards.map(r=>r?.type)).size!==i.rewards.length||
       i.rewards.some(r=>!r||(!skus.has(r.type)&&!['coins','points'].includes(r.type))||!int(r.qty,1,10000)||!int(r.weight,i.kind==='random'?1:0,10000))||
       i.kind==='random'&&i.rewards.reduce((n,r)=>n+r.weight,0)!==10000)throw Error('请检查奖品和数量，随机掉率之和应为 100%');
  }
  const oldCoins=coinRewards(before.items),newCoins=coinRewards(c.items);
  const needsPassword=c.items.some(i=>{
    if(!oldCoins.has(i.sku)&&!newCoins.has(i.sku))return false;
    const old=before.items.find(o=>o.sku===i.sku);
    return !old||old.kind!==i.kind||old.rewards.length!==i.rewards.length||i.rewards.some((r,index)=>{
      const prior=old.rewards[index];
      return prior.type!==r.type||prior.qty!==r.qty||prior.weight!==r.weight;
    });
  });
  const items=c.items.map(({sku,name,description,icon,days,category,stackable,color,kind,rewards})=>
    ({sku,name,description,icon,days,category,stackable,color,kind,rewards:rewards.map(({type,qty,weight})=>({type,qty,weight}))}));
  const body=JSON.stringify({items,blockedWords:c.blockedWords,adMode:c.adMode});
  const result=await tx.query('UPDATE item_config SET version=version+1,body=$1 WHERE id=1 AND version=$2 RETURNING version',[body,c.version]);
  if(!result.rows.length)throw Error('道具库已更新，请刷新');
  return needsPassword;
}
export async function deduct(tx:Transaction,id:string,sku:string,qty:number){
  if(!int(qty,1,10000))throw Error('请核对扣除数量');
  const col=sku==='shortticket'?'shorttickets':sku==='teamticket'?'teamtickets':'';
  const result=col?await tx.query<{qty:number}>(`UPDATE accounts SET ${col}=${col}-$2 WHERE id=$1 AND ${col}>=$2 RETURNING ${col} AS qty`,[id,qty]):
    await tx.query<{qty:number}>('UPDATE inventory SET qty=qty-$3 WHERE actor=$1 AND sku=$2 AND qty>=$3 RETURNING qty',[id,sku,qty]);
  if(!result.rows.length)throw Error('道具不足或已过期');
  if((col||sku==='high-ticket')&&result.rows[0].qty===0){
    await tx.query(`UPDATE accounts SET waiting=false,useticket=false WHERE id=$1 AND waiting AND (
      ($2='high-ticket' AND tier=2 AND useticket) OR
      (($2='teamticket' AND queue IN ('保皇','够级') OR $2='shortticket' AND useticket AND queue NOT IN ('保皇','够级'))
       AND NOT (tier=2 AND useticket AND EXISTS(SELECT 1 FROM inventory WHERE actor=$1 AND sku='high-ticket' AND qty>0))))`,[id,sku]);
  }
}
export async function expireStock(tx:Transaction,actor?:string){
  const {rows}=await tx.query<{actor:string;sku:string;qty:number;ref:string}>(`SELECT actor,sku,sum(qty)::int qty,min(id)::text ref FROM item_lots
    WHERE expires<=now() AND ($1::text IS NULL OR actor=$1) GROUP BY actor,sku ORDER BY actor,sku`,[actor??null]);
  for(const r of rows){
    for(let n=r.qty;n>0;n-=10000)await deduct(tx,r.actor,r.sku,Math.min(n,10000));
    if(r.sku==='shortticket'||r.sku==='teamticket'){
      await tx.query("INSERT INTO ledger(actor,kind,ref,coins,tickets,teamtickets) VALUES($1,'ticket-expiry',$2,0,$3,$4)",
        [r.actor,r.ref,r.sku==='shortticket'?-r.qty:0,r.sku==='teamticket'?-r.qty:0]);
    }
  }
}
export async function inventory(tx:Transaction,id:string,c:Library){
  const {rows}=await tx.query<{sku:string;qty:number;expiresAt:Date|null}>(`WITH stock AS (
    SELECT sku,qty FROM inventory WHERE actor=$1 AND qty>0 UNION ALL SELECT 'shortticket',shorttickets FROM accounts WHERE id=$1 AND shorttickets>0
    UNION ALL SELECT 'teamticket',teamtickets FROM accounts WHERE id=$1 AND teamtickets>0),
    lots AS (SELECT sku,sum(qty)::int qty,expires FROM item_lots WHERE actor=$1 GROUP BY sku,expires),
    permanent AS (SELECT s.sku,s.qty-coalesce(sum(l.qty),0)::int qty FROM stock s LEFT JOIN lots l USING(sku) GROUP BY s.sku,s.qty)
    SELECT sku,qty,expires AS "expiresAt" FROM lots UNION ALL SELECT sku,qty,NULL FROM permanent WHERE qty>0
    ORDER BY sku,"expiresAt" NULLS LAST`,[id]);
  const items=new Map(c.items.map(i=>[i.sku,i]));
  return rows.map(({sku,qty,expiresAt})=>{
    const i=items.get(sku);
    return {sku,qty,expiresAt:expiresAt?.toISOString()??null,name:i?.name??sku,stackable:i?.stackable??true};
  });
}

// Lots capture the expiry policy at grant time. All existing spending paths consume the oldest timed lots first.
export const stockSchema=`
CREATE TABLE IF NOT EXISTS item_config(id int PRIMARY KEY CHECK(id=1),version int NOT NULL,body jsonb NOT NULL);
INSERT INTO item_config VALUES(1,0,'${JSON.stringify(defaults).replaceAll("'","''")}') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS item_lots(id bigserial PRIMARY KEY,actor text,sku text,qty int NOT NULL,expires timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS item_expiry ON item_lots(expires,actor,sku);
CREATE INDEX IF NOT EXISTS item_actor_expiry ON item_lots(actor,sku,expires,id);
CREATE TABLE IF NOT EXISTS hand_swap(actor text PRIMARY KEY);
CREATE OR REPLACE FUNCTION record_stock(p text,s text,d int) RETURNS void LANGUAGE plpgsql AS $$
DECLARE days int; lot record;
BEGIN
 IF d>0 THEN
   SELECT (x->>'days')::int INTO days FROM item_config c CROSS JOIN jsonb_array_elements(c.body->'items') x WHERE x->>'sku'=s;
   IF days>0 THEN INSERT INTO item_lots(actor,sku,qty,expires) VALUES(p,s,d,now()+make_interval(days=>days)); END IF;
 ELSIF d<0 THEN
   FOR lot IN SELECT id,qty FROM item_lots WHERE actor=p AND sku=s ORDER BY expires,id FOR UPDATE LOOP
     IF lot.qty<=-d THEN DELETE FROM item_lots WHERE id=lot.id; ELSE UPDATE item_lots SET qty=qty+d WHERE id=lot.id; END IF;
     d:=d+lot.qty; EXIT WHEN d>=0;
   END LOOP;
 END IF;
END; $$;
CREATE OR REPLACE FUNCTION record_changes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='inventory' THEN
  PERFORM record_stock(NEW.actor,NEW.sku,NEW.qty-coalesce(OLD.qty,0));
  IF NEW.sku='lucky-hand' AND NEW.qty=0 THEN DELETE FROM hand_swap WHERE actor=NEW.actor; END IF;
 ELSE
  PERFORM record_stock(NEW.id,'shortticket',NEW.shorttickets-OLD.shorttickets);
  PERFORM record_stock(NEW.id,'teamticket',NEW.teamtickets-OLD.teamtickets);
 END IF;
 RETURN NEW;
END; $$;
CREATE OR REPLACE TRIGGER item_change AFTER INSERT OR UPDATE OF qty ON inventory FOR EACH ROW EXECUTE FUNCTION record_changes();
CREATE OR REPLACE TRIGGER ticket_change AFTER UPDATE OF shorttickets,teamtickets ON accounts FOR EACH ROW EXECUTE FUNCTION record_changes();
`;
