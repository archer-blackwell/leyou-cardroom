import { createHash } from 'node:crypto';
import type { Transaction } from '@electric-sql/pglite';

export function botProfile(room:string,seat:number){
  const seed=createHash('sha256').update(room).digest();
  const portraits=[0,1,2,3,4,5];
  for(let i=portraits.length-1;i>0;i--){
    const j=seed[i]%(i+1);
    [portraits[i],portraits[j]]=[portraits[j],portraits[i]];
  }
  const portrait=portraits[seat],gender=portrait<3?'男':'女';
  const male=['修竹','松远','江枫','望舒','青岳','云舟'];
  const female=['若兰','清荷','映月','听雪','采薇','疏影'];
  // Rotate the six names once per room, so peers always see the same distinct seats.
  const index=(seat+seed[12])%6;
  return {gender,name:(gender==='男'?male:female)[index],avatar:'guest'+portrait};
}

export async function preferences(tx:Transaction,id:string){
  const {rows}=await tx.query<{variant:string;tier:number;social:boolean;practice:boolean;total:number;tiles:number}>(`
    WITH played AS (SELECT coalesce(game->>'variant','斗地主') variant, coalesce((terms->>'social')::boolean,false) social,
      practice, coalesce(finished,created) ended, coalesce((terms->>'tier')::int, CASE WHEN (terms->>'base')::int IN (20,200) THEN 2 WHEN (terms->>'base')::int IN (5,100) THEN 1 ELSE 0 END) tier, id
      FROM rooms WHERE seats ? $1 AND game->>'phase'='done'),
    week AS (SELECT count(*)::int total,count(*) FILTER (WHERE variant IN ('推倒胡','血战到底'))::int tiles
      FROM played WHERE ended >= now()-interval '7 days')
    SELECT played.*,week.* FROM played CROSS JOIN week ORDER BY ended DESC,id DESC LIMIT 1`,[id]);
  const last=rows[0];
  return {recommendation:last&&last.tiles>last.total*.6?'麻将':'扑克',
    lastCompleted:last?{variant:last.variant,tier:last.social?0:last.tier,social:last.social,practice:last.practice}:null};
}

