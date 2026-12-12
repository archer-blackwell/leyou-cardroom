export type ActionNotice = {
  kind:string; cards:number[]; value?:string; label?:string; special?:string;
  pattern?:{kind:string;high:number;length:number}|null;
  effects?:string[];faces?:string[];seq?:number;pending?:boolean;fromSeat?:number;
};

const actions:Record<string,string>={
  '不出':'pass','过':'pass','过牌':'pass','进贡':'tribute','烧牌':'burn','闷牌':'men','宣点':'declare',
  '册封':'appoint','明保':'guard-open','暗保':'guard-hidden','特画':'special-card','碰':'peng',
  '杠':'gang','明杠':'open-kong','暗杠':'concealed-kong','补杠':'added-kong','补杠完成':'added-kong','自摸':'self-win','点炮胡':'discard-win','抢杠胡':'rob-win','胡':'ordinary-win',
};
const ranks=['3','4','5','6','7','8','9','10','J','Q','K','A','2','小王','大王','特画'];
function actionVoice(label:string){
  return label.startsWith('吃')?'chi':actions[label];
}
export function feedback(ev:ActionNotice,tiles:boolean,legacyPattern?:ActionNotice['pattern'],privateReadySeq?:number,viewerSeat?:number){
  const label=ev.label||ev.value||'';
  const pattern=ev.pattern||legacyPattern;
  const kind=pattern?.kind||'';
  const voices:string[]=[];
  const sounds:('ready-chime'|'end-chime')[]=[];
  const add=(value?:string)=>{if(value&&!voices.includes(value))voices.push(value);};
  if(tiles&&(ev.kind==='play'||ev.value==='出牌')&&ev.cards.length===1){
    const id=ev.cards[0];
    if(Number.isInteger(id)&&id>=0&&id<136)add('tile-'+Math.floor(id/4));
    if(privateReadySeq!==undefined&&privateReadySeq===ev.seq){
      add('ready');sounds.push('ready-chime');
    }
  }
  const lineFor=(action:string)=>tiles&&action==='点炮胡'&&viewerSeat!==undefined&&viewerSeat===ev.fromSeat?'dealt-in':actionVoice(action);
  if(!(tiles&&label==='补杠'&&ev.pending))add(lineFor(label));
  for(const extra of ev.effects||[])add(lineFor(extra));
  const special=ev.special||'';
  if(special==='men')add('men');
  if(special==='burn')add('burn');
  if(special==='guard')add('special-card');
  if(ev.kind==='pass')add('pass');
  if(!tiles&&(!voices.length||kind==='rocket'||kind==='bomb')){
    let call=kind;
    if(kind==='group'){
      const len=ev.cards.length;
      const printed=ev.cards.map(c=>c%54<52?Math.floor(c%54/4):c%54-39);
      call=printed.every(r=>r===printed[0])&&len<=3?['','single','pair','triple'][len]:'group';
    }
    if(call==='single'||call==='pair'){
      const rank=ranks[pattern!.high];
      add(rank==='特画'?'special-card':call+'-'+rank);
    }else if(call.startsWith('plane'))add('plane');
    else if(call)add(call);
    else if(special==='drum')add('bomb');
  }
  if(tiles){
    if(ev.effects?.includes('流局'))add('draw-game');
    else if(ev.effects?.includes('本局结束'))add('round-end');
    if(voices.includes('round-end')||voices.includes('draw-game'))sounds.push('end-chime');
  }
  const impact=voices.includes('burn')?'烧牌':voices.includes('rocket')?'王炸':voices.includes('bomb')?'炸弹':'';
  const win=voices.some(v=>['self-win','discard-win','rob-win','ordinary-win','dealt-in'].includes(v));
  const slide=kind==='straight'||kind==='pairs'||kind.startsWith('plane');
  return {voices,sounds,slide,impact,win};
}

export function deskOrder(ids:number[],tiles:boolean){
  return tiles?ids.slice():ids.slice().sort((a,b)=>a%54-b%54||a-b);
}

// Fit complete faces between the two side seats. Each row shares a baseline.
export function deskSpread(count:number,width:number,available:number,aspect:number){
  const zone=width*.57,gap=1.5;
  let best=0,cols=1;
  for(let rows=1;rows<=Math.max(1,count);rows++){
    const columns=Math.max(1,Math.ceil(count/rows));
    const height=Math.min(82,(available-gap*(rows-1))/rows,(zone-gap*(columns-1))/(columns*aspect));
    if(height>best){best=height;cols=columns;}
  }
  const h=Math.max(1,best),w=h*aspect,rows=Math.ceil(count/cols);
  const points=Array.from({length:count},(_,i)=>{
    const row=Math.floor(i/cols),length=Math.min(cols,count-row*cols);
    return {x:(i%cols-(length-1)/2)*(w+gap),y:(row-(rows-1)/2)*(h+gap)};
  });
  return {points,w,h,totalH:rows*h+Math.max(0,rows-1)*gap};
}