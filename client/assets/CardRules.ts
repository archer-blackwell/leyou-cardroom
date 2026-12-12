export const rank = (card: number) => card < 52 ? Math.floor(card / 4) : card - 39;

export interface Pattern { kind: string; high: number; length: number }

export function patterns(cards: number[]): Pattern[] {
  if (!cards.length || new Set(cards).size !== cards.length ||
      !cards.every(c => Number.isInteger(c) && c >= 0 && c < 54)) return [];
  const counts = Array<number>(15).fill(0);
  for (const card of cards) counts[rank(card)]++;
  const groups = counts.map((n, r) => ({ n, r })).filter(g => g.n);
  const size = cards.length;
  const found: Pattern[] = [];
  function add(kind: string, high: number) { found.push({ kind, high, length: size }); }
  if (groups.length === 1) add(['', 'single', 'pair', 'triple', 'bomb'][size], groups[0].r);
  if (size === 2 && counts[13] && counts[14]) add('rocket', 14);
  for (const { n, r } of groups) {
    if (n === 3 && size === 4) add('three-one', r);
    if (n === 3 && size === 5 && groups.some(g => g.n === 2)) add('three-two', r);
    if (n === 4 && size === 6) add('four-singles', r);
    if (n === 4 && size === 8 && groups.filter(g => g.n === 2).length === 2) add('four-pairs', r);
  }
  const high = groups[groups.length-1].r;
  const run = high <= 11 && high - groups[0].r + 1 === groups.length;
  if (run && size >= 5 && groups.every(g => g.n === 1)) add('straight', high);
  if (run && groups.length >= 3 && groups.every(g => g.n === 2)) add('pairs', high);
  for (let start = 0; start < 11; start++) {
    for (let end = start; end <= 11 && counts[end] === 3; end++) {
      const width = end - start + 1;
      if (width < 2) continue;
      const wings = groups.filter(g => g.r < start || g.r > end);
      if (!wings.length) add('plane', end);
      if (size === width * 4) add('plane-singles', end);
      if (size === width * 5 && wings.every(g => g.n === 2)) add('plane-pairs', end);
    }
  }
  return found;
}

export function beats(next: Pattern, last: Pattern | null) {
  if (!last) return true;
  if (next.kind === last.kind) return next.length === last.length && next.high > last.high;
  return next.kind === 'rocket' || (next.kind === 'bomb' && last.kind !== 'rocket');
}

interface Turn {
  hand:number[]; seat:number; variant?:string; team?:boolean; ops?:string[];
  last:number[];lastPattern?:Pattern|null;first?:boolean;leader?:number;opened?:boolean;burner?:number;heads?:boolean;
  face?:Record<number,string>;eligible?:number[];melds?:number[][][];missing?:number[];
}
export function legalSelection(t:Turn,op:string,cards:number[]):boolean {
  if(t.ops&&!t.ops.includes(op))return false;
  if(new Set(cards).size!==cards.length||cards.some(c=>!t.hand.includes(c)))return false;
  if(op==='册封')return cards.length===1&&!!t.eligible?.includes(cards[0]);
  const tile=(c:number)=>Math.floor(c/4),suit=(c:number)=>Math.floor(c/36);
  if(op==='暗杠'||op==='补杠'){
    if(!cards.length)return true;
    if(cards.length!==1)return false;
    const id=tile(cards[0]);
    return op==='暗杠'?suit(cards[0])!==t.missing?.[t.seat]&&t.hand.filter(c=>tile(c)===id).length===4:
      !!t.melds?.[t.seat].some(group=>group.length===3&&group.every(c=>tile(c)===id));
  }
  if(op!=='烧牌'&&op!=='出牌'&&op!=='宣点')return true;
  if(!cards.length)return false;
  if(t.melds){const missing=t.missing?.[t.seat];
    return cards.length===1&&(!t.hand.some(c=>suit(c)===missing)||suit(cards[0])===missing);}
  if(!t.team){
    const table=t.lastPattern===undefined?(patterns(t.last||[])[0]||null):t.lastPattern;
    return (!t.first||t.variant!=='跑得快'||cards.includes(0))&&patterns(cards).some(p=>beats(p,table));
  }
  const score=(c:number)=>t.face?.[c]==='特画'?15:rank(c%54);
  const gouji=t.variant==='够级',values=cards.map(score);
  const glued=gouji&&values.some(r=>r<12),regular=values.filter(r=>r<(glued?12:13));
  if(regular.some(r=>r!==regular[0])||regular.includes(0)&&regular.length!==cards.length)return false;
  if(regular[0]===0&&cards.length!==t.hand.length)return false;
  const rest=t.hand.filter(c=>!cards.includes(c)).map(score);
  if(gouji&&regular[0]===1&&!t.opened&&rest.some(r=>r>1&&r<13))return false;
  if(gouji&&(op==='烧牌'||t.burner===t.seat)){
    if(new Set(rest.filter(r=>r<13)).size>rest.filter(r=>r>=13).length+1)return false;
    if(t.burner===t.seat&&rest.length&&!values.some(r=>r>=13))return false;
  }
  if(op==='宣点'){
    const high=regular[0]??Math.max(...values);
    const minimum=high>=12?1:high>=10?2:high>=7?12-high:Infinity;
    if(!gouji||t.opened||t.last.length||cards.length<Math.max(2,minimum)||values.some(r=>r>=13))return false;
  }
  if(!t.last?.length)return true;
  const last=t.last.map(score);
  const base=t.lastPattern?.high??Math.min(...last);
  if(gouji&&t.heads&&t.leader!==undefined&&t.seat!==(t.leader+3)%6&&op!=='烧牌'){
    const limit=base>=12?1:base>=10?2:base>=7?12-base:Infinity;
    if(last.some(r=>r>=13)||last.length>=limit)return false;
  }
  const ordered=(rs:number[],b:number)=>rs.map(r=>gouji&&r===12&&b<12?b:r).sort((a,b)=>b-a);
  const before=ordered(last,base),after=ordered(values,regular[0]??Math.max(...values));
  return before.length===after.length&&after.every((v,i)=>v>before[i]);
}
