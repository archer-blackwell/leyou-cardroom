import {patterns,rank,beats,type Pattern} from '../shared/cards.ts';

// One representative per rank distribution. Equivalent suits need not occupy separate hint slots.
export function cardHints(hand:number[],last:Pattern|null,accept:(cards:number[])=>boolean=()=>true):number[][]{
  const groups=Array.from({length:15},()=>[] as number[]);
  for(const c of [...hand].sort((a,b)=>a-b))groups[rank(c)].push(c);
  const result=new Map<string,{cards:number[];power:number;high:number}>();
  function add(cards:number[]){
    if(last&&cards.length!==last.length&&cards.length!==4&&cards.length!==2)return;
    const p=patterns(cards).find(p=>beats(p,last));
    if(!p||!accept(cards))return;
    const key=cards.map(rank).sort((a,b)=>a-b).join(',');
    result.set(key,{cards,power:p.kind==='rocket'?2:p.kind==='bomb'?1:0,high:p.high});
  }
  function wings(main:number[],count:number,pairs:boolean){
    const banned=new Set(main.map(rank)),extra:number[]=[];
    const unit=pairs?2:1;
    function visit(r:number,left:number){
      if(!left){add([...main,...extra]);return;}
      for(let i=r;i<groups.length;i++){
        if(banned.has(i))continue;
        const max=pairs?Math.min(1,Math.floor(groups[i].length/2)):groups[i].length;
        for(let n=1;n<=Math.min(left,max);n++){
          extra.push(...groups[i].slice(0,n*unit));visit(i+1,left-n);extra.splice(-n*unit);
        }
      }
    }
    if(!last||last.length===main.length+count*unit)visit(0,count);
  }
  for(let i=0;i<15;i++){
    const group=groups[i];
    for(let n=1;n<=group.length;n++)add(group.slice(0,n));
    if(group.length>=3){wings(group.slice(0,3),1,false);wings(group.slice(0,3),1,true);}
    if(group.length===4){wings(group,2,false);wings(group,2,true);}
    for(const [width,min] of [[1,5],[2,3],[3,2]]){
      const run:number[]=[];
      for(let end=i;end<12&&groups[end].length>=width;end++){
        run.push(...groups[end].slice(0,width));
        const length=end-i+1;
        if(length>=min){add([...run]);if(width===3){wings(run,length,false);wings(run,length,true);}}
      }
    }
  }
  if(groups[13].length&&groups[14].length)add([52,53]);
  return [...result.values()].sort((a,b)=>a.power-b.power||(!last?a.cards.length-b.cards.length:0)||a.high-b.high).map(p=>p.cards);
}
