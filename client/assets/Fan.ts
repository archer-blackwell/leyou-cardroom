type Group=[string,number[]];
type Mode='poker'|'team'|'tiles';
export interface RackCard {
  id:number;rank:string;sameRank:number[];open:boolean;marked:boolean;
  x:number;row:number;exposed:number;count:number;
}

// Bounds measured on the 155 × 217 poker atlas, including both glyphs of 10
// and the suit under the index. Jokers use a taller vertical index.
export function cornerRatio(rank:string){
  const pixels=rank==='10'?36:rank.endsWith('王')?26:33;
  return pixels/155;
}

export function handRack(groups:Group[],selected:number[],span:number,mode:Mode,maxHeight:number){
  const tiles=mode==='tiles',aspect=tiles?8/11:5/7;
  const same=new Map<string,number[]>();
  const items:RackCard[]=[];
  for(const [label,ids] of groups){
    const rank=label.replace(/^[♠♥♣♦]/,'');
    let copies=same.get(rank);if(!copies){copies=[];same.set(rank,copies);}
    copies.push(...ids);
    for(const id of ids)items.push({id,rank,sameRank:copies,marked:selected.includes(id),open:false,x:0,row:0,exposed:0,count:0});
  }
  const count=items.length,rows=(mode==='team'&&count>16||tiles&&count>8&&span<610)?2:1;
  let split=rows===1?count:Math.ceil(count/2);
  if(rows===2&&count%2&&items[split-1].rank===items[split].rank&&items[split-2]?.rank!==items[split-1].rank)split--;
  const lines=rows===1?[items]:[items.slice(0,split),items.slice(split)];
  // On a full team rack, keep the printed indices large. Every gap still
  // exposes the complete index plus the touch margin before any fan-out.
  const baseGap=2.5,reserve=mode==='team' ? 0.5 : 2.5;
  let cardW=Math.min(64,maxHeight*aspect);
  for(const line of lines){
    if(tiles){cardW=Math.min(cardW,(span-2*(line.length-1))/Math.max(1,line.length));continue;}
    const indices=line.slice(0,-1).reduce((sum,slot)=>sum+cornerRatio(slot.rank),0);
    cardW=Math.min(cardW,(span-(line.length-1)*(baseGap+reserve))/(1+indices));
  }
  const cardH=cardW/aspect;
  for(const [index,line] of lines.entries()){
    if(!line.length)continue;
    const rowRanks=new Set(line.filter(s=>s.marked).map(s=>s.rank));
    let activeGaps=0;
    const gaps=line.slice(0,-1).map(slot=>{
      slot.open=slot.sameRank.some(id=>selected.includes(id));
      if(tiles)return cardW+2;
      if(rowRanks.has(slot.rank))activeGaps++;
      return cornerRatio(slot.rank)*cardW+baseGap;
    });
    const last=line[line.length-1];
    last.open=last.sameRank.some(id=>selected.includes(id));
    const spare=Math.max(0,span-cardW-gaps.reduce((sum,n)=>sum+n,0));
    const even=tiles?0:Math.min(cardW*(span>=580?.43:.17),spare*(span>=580?.87:.55)/Math.max(1,gaps.length));
    const spread=Math.min(cardW*.17,Math.max(0,spare-even*gaps.length)/Math.max(1,activeGaps));
    let used=cardW;
    for(let i=0;i<gaps.length;i++){gaps[i]+=even+(!tiles&&rowRanks.has(line[i].rank)?spread:0);used+=gaps[i];}
    let x=(span-used)/2;
    for(let i=0;i<line.length;i++){
      const slot=line[i];
      slot.x=x;slot.row=index;slot.exposed=gaps[i]??cardW;
      // One count per contiguous rank run on a row. The physical cards remain visible.
      if(!tiles&&slot.sameRank.length>1&&(i===0||line[i-1].rank!==slot.rank))slot.count=slot.sameRank.length;
      x+=slot.exposed;
    }
  }
  return {rows,items,cardW,cardH};
}

export function tapFan(slot:RackCard,current:number[],tiles:boolean,eligible?:number[]){
  if(eligible&&!eligible.includes(slot.id))return {selected:current,rejected:true};
  if(tiles||eligible)return {selected:current.includes(slot.id)?[]:[slot.id],rejected:false};
  const next=new Set(current);
  if(slot.open){
    if(next.has(slot.id))next.delete(slot.id);else next.add(slot.id);
  }else for(const id of slot.sameRank)next.add(id);
  return {selected:Array.from(next),rejected:false};
}

// Selection is keyed by physical ID, including identical cards in different decks.
export function strokeFan(current:Set<number>,cards:number[],remove:boolean,single:boolean,eligible?:number[]){
  const id=cards.find(c=>(!eligible||eligible.includes(c))&&current.has(c)===remove);
  if(id===undefined)return false;
  if(single||eligible)current.clear();
  if(remove)current.delete(id);else current.add(id);
  return true;
}
