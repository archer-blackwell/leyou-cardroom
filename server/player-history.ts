import type {Transaction} from '@electric-sql/pglite';
import type {Game} from './game.ts';
import {isTeam,isTiles,won,type Regional} from './regional.ts';

type Outcome='win'|'loss'|'draw'|'pending'|'unknown';
type Placement={outcome:Outcome;rank:number|null;rankLabel:string|null};
const result=(outcome:Outcome,rank:number|null=null,rankLabel:string|null=null):Placement=>({outcome,rank,rankLabel});

export function placement(game:Game|Regional,seat:number,size:number,winGroups:number[][]=[]):Placement{
  if(game.phase!=='done')return result('pending');
  if(!('variant' in game)){
    if(![0,1,2].includes(game.winner)||![0,1,2].includes(game.landlord))return result('unknown');
    const win=(game.winner===game.landlord)===(seat===game.landlord);
    return result(win?'win':'loss',win?1:2,'阵营第'+(win?1:2)+'名');
  }
  if(game.board){
    if(game.winner<0)return result('draw');
    return game.winner===seat?result('win',1,'第1名'):result('loss',2,'第2名');
  }
  if(isTiles(game.variant)){
    const winners=game.mj?.wins;
    if(!Array.isArray(winners))return result('unknown');
    if(!winners.length)return result('draw');
    if(!winners.includes(seat))return result('loss');
    if(winners.length===1)return result('win',1,'胡牌第1名');
    // A later claim on the same discard lists all earlier winners of that discard.
    if(!winners.every(i=>winGroups.some(group=>group.includes(i))))return result('win');
    const group=winGroups.filter(g=>g.includes(seat)).at(-1)!;
    const rank=1+Math.min(...group.map(i=>winners.indexOf(i)));
    return result('win',rank,(group.length>1?'并列':'胡牌')+'第'+rank+'名');
  }
  if(isTeam(game.variant)){
    if(new Set(game.order).size!==size||!Array.from({length:size},(_,i)=>i).every(i=>game.order.includes(i)))return result('unknown');
    if(game.variant==='保皇'&&![game.guard,game.emperor].every(i=>game.order.includes(i)))return result('unknown');
    const winner=won(game,seat),draw=!game.order.some(i=>won(game,i)),rank=game.order.indexOf(seat)+1;
    return result(draw?'draw':winner?'win':'loss',rank,'个人第'+rank+'名');
  }
  // 跑得快在首家出完时结束，其余座位没有出完先后。
  if(game.winner<0||game.winner>=size||!Number.isInteger(game.winner))return result('unknown');
  return game.winner===seat?result('win',1,'第1名'):result('loss');
}

type HistoryRow={
  id:string;game:Game|Regional;seats:string[];created:Date;ended:Date|null;practice:boolean;matched:boolean;social:boolean;
  coins:number|null;recorded:boolean;offline:number[]|null;groups:number[][];
};
const pageSize=20;
export async function playerHistory(tx:Transaction,id:string,page:number,limit=pageSize){
  if(!Number.isInteger(page)||page<0||page>100000)throw Error('页码无效');
  const {rows}=await tx.query<HistoryRow>(`WITH recent AS (
      SELECT r.* FROM rooms r WHERE seats ? $1 AND (game->>'phase'='done'
        OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(game->'auto') a WHERE seats->>(a::int)=$1))
      ORDER BY coalesce(finished,created) DESC,id DESC LIMIT $2 OFFSET $3)
    SELECT r.id,r.game,r.seats,r.created,r.practice,coalesce((r.terms->>'social')::boolean,false) social,
      EXISTS(SELECT 1 FROM match_samples m WHERE m.room=r.id) matched,
      coalesce(r.finished,(SELECT at FROM room_moves WHERE room_id=r.id AND version=(r.game->>'version')::int AND r.game->>'phase'='done')) ended,
      r.result->'offlineSeats' offline,r.result IS NOT NULL AND r.result<>'null'::jsonb recorded,
      (SELECT CASE WHEN bool_or(l.kind='settle') OR r.practice OR (r.terms->>'social')::boolean THEN sum(l.coins)::int END
        FROM ledger l WHERE l.actor=$1 AND l.ref=r.id AND l.kind IN ('admit','settle','practice','loss-waiver','double-win')) coins,
      coalesce((SELECT jsonb_agg(public_event->'winners' ORDER BY version) FROM room_moves
        WHERE room_id=r.id AND public_event ? 'winners'),'[]'::jsonb) groups
    FROM recent r ORDER BY coalesce(r.finished,r.created) DESC,r.id DESC`,[id,limit+1,page*limit]);
  return {hasMore:rows.length>limit,rows:rows.slice(0,limit).map(r=>{
    const seat=r.seats.indexOf(id),g=r.game,name='variant' in g?g.variant:'斗地主';
    const placementInfo=placement(g,seat,r.seats.length,r.groups),done=g.phase==='done';
    const left=g.auto?.includes(seat),status=left?'left':!Array.isArray(r.offline)?'unknown':r.offline.includes(seat)?'offline':'normal';
    // In recorded practice/social games absent reward ledger rows mean zero. A missing historic cash settlement is unknown.
    const netCoins=done?(r.coins??(r.recorded&&(r.practice||r.social)?0:null)):null;
    return {id:r.id,name,entryMode:r.social?'friend':r.practice&&!r.matched?'practice':'match',practice:r.practice,
      startedAt:r.created.toISOString(),endedAt:r.ended?.toISOString()??null,...placementInfo,won:placementInfo.outcome==='win',netCoins,status};
  })};
}
