// Keep the printed piece undistorted as it moves between a rack, the table and the record.
export const pokerAspect=5/7,tileAspect=8/11;
export function isTileFace(value:string){
  return value==='麻将背'||/^(?:[一二三四五六七八九][万筒条]|[东南西北中发白梅兰竹菊])$/.test(value);
}

const ranks=['3','4','5','6','7','8','9','10','J','Q','K','A','2','小王','大王'];
const suits=['♠','♥','♣','♦'];
export const tileFaceRows=[...['万','筒','条'].map(s=>Array.from('一二三四五六七八九',n=>n+s)),Array.from('东南西北中发白')];
const rank=(c:number)=>c%54<52?Math.floor(c%54/4):c%54-39;
export function face(c:number,t:any){
  if(t.face?.[c])return t.face[c];
  // A batched discard event may precede the latest public face map.
  if(t.melds){
    const type=Math.floor(c/4);
    return tileFaceRows[Math.floor(type/9)][type%9];
  }
  return ranks[rank(c)];
}
export function handGroups(t:any,bySuit:boolean){
  const tiles=!!t.melds,appoint=!!t.eligible?.length;
  const cards:number[]=appoint?t.eligible:t.hand;
  const order=(c:number)=>tiles?c:(((bySuit||appoint)?(c%54<52?c%54%4:4)*16:0)+(face(c,t)==='特画'?15:rank(c)))*256+c;
  const groups=new Map<string,number[]>();
  for(const c of cards.slice().sort((a,b)=>order(a)-order(b))){
    const label=(!tiles&&(bySuit||appoint)&&c%54<52?suits[c%54%4]:'')+face(c,t);
    let group=groups.get(label);if(!group){group=[];groups.set(label,group);}group.push(c);
  }
  return Array.from(groups.entries());
}

export function pip(c:number){return c%54<52?suits[c%54%4]:'';}
export function printedRank(c:number){return ranks[rank(c)];}

// The printed corner indices determine the stack. The guard mark is shown
// on the actual card and a stack opens to all of its individual cards.
export function visibleHand(t:any,bySuit:boolean){
  const groups=handGroups({...t,eligible:[],face:t.melds?t.face:undefined},bySuit);
  return !t.melds&&!bySuit?groups.reverse():groups;
}
