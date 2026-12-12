import type {Transaction} from '@electric-sql/pglite';

type Slot='frame'|'back'|'bubble'|'effect'|'board';
type Outfit=Partial<Record<Slot,string>>;
const slots=new Map<string,Slot>([
  ['frame','frame'],['first-frame','frame'],['rich-frame','frame'],
  ['porcelain-board','board'],['wood-board','board'],['marble-board','board'],
  ['back','back'],['royal-back','back'],['bubble','bubble'],['vip-bubble','bubble'],['play-effect','effect'],
]);

// Earlier builds displayed the bamboo back immediately after purchase. Preserve that choice once.
export const outfitSchema=`
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS equipped jsonb;
UPDATE accounts a SET equipped=CASE WHEN EXISTS(SELECT 1 FROM inventory i WHERE i.actor=a.id AND i.sku='back' AND i.qty>0)
  THEN '{"back":"back"}'::jsonb ELSE '{}'::jsonb END WHERE equipped IS NULL;
ALTER TABLE accounts ALTER COLUMN equipped SET DEFAULT '{}', ALTER COLUMN equipped SET NOT NULL;`;

export async function equipItem(tx:Transaction,id:string,sku:string,wear:boolean){
  const slot=slots.get(sku);
  if(!slot||typeof wear!=='boolean')throw Error('请选择可穿戴的外观');
  if(!wear){
    // Replaying an old unequip must never clear a newer item in the same slot.
    await tx.query('UPDATE accounts SET equipped=equipped-$2::text WHERE id=$1 AND equipped->>$2=$3',[id,slot,sku]);
    return;
  }
  const changed=await tx.query(`UPDATE accounts SET equipped=equipped||jsonb_build_object($2::text,$3::text)
    WHERE id=$1 AND EXISTS(SELECT 1 FROM inventory WHERE actor=$1 AND sku=$3 AND qty>0) RETURNING id`,[id,slot,sku]);
  if(!changed.rows.length)throw Error('尚未拥有这件外观');
}

export async function outfitsFor(tx:Transaction,ids:string[]){
  const rows=await tx.query<{id:string;slot:Slot;sku:string}>(`SELECT a.id,e.key AS slot,i.sku
    FROM accounts a CROSS JOIN LATERAL jsonb_each_text(a.equipped) e JOIN inventory i ON i.sku=e.value
    WHERE a.id=ANY($1::text[]) AND i.actor=a.id AND i.qty>0`,[ids]);
  const result=new Map<string,Outfit>();
  for(const {id,slot,sku} of rows.rows){
    if(slots.get(sku)!==slot)continue;
    const outfit=result.get(id)??{};outfit[slot]=sku;result.set(id,outfit);
  }
  return result;
}

