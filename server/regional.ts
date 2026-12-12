import {boardGames,boardBot,boardSteps,createBoard,isBoardGame,takeBoardTurn,type Board} from './board-games.ts';
import {cardHints} from './card-hints.ts';
import {randomInt} from 'node:crypto';
import {rank,patterns,beats,type Pattern} from '../shared/cards.ts';
import {tileFace,tileMove,tileOps,tileBot,visibleMelds,trackPrivateReady,type Mahjong} from './mahjong.ts';
export const variants=['跑得快','够级','保皇','血战到底','推倒胡',...boardGames];
const names=['3','4','5','6','7','8','9','10','J','Q','K','A','2','小王','大王'];
export type RegionalAction={kind:string;cards?:number[];value?:string;from?:number;to?:number};
export interface Tribute {from:number;to:number;reason:'闷贡'|'烧贡'|'点贡'|'落贡';count:number}
export interface Regional {
  trustSince?:Record<number,number>;forcedPass?:boolean;variant:string;hands:number[][];turn:number;phase:'play'|'done';version:number;winner:number;status:string;
  lastCards:number[];leader:number;passed:number[];order:number[];pattern:Pattern|null;first:boolean;
  emperor:number;guard:number;mark:number;revealed:boolean;declare:boolean;opened:boolean[];burner:number;lastSpecial:string;
  pendingTribute?:{from:number;to:number;card:number;refund?:number;debt:Tribute}[];tributeLead?:number;
  board?:Board;mj:Mahjong;auto?:number[]; appoint?:boolean; shown?:number; burnTarget?:number; event?:{kind:string;version:number};playedVersion?:number; lastSeat?:number; debts?:Tribute[]; transfers?:Tribute[];
}
export const isTiles=(v:string)=>v==='血战到底'||v==='推倒胡';
export const isTeam=(v:string)=>v==='够级'||v==='保皇';
function shuffle(arr:number[]){for(let i=arr.length-1;i>0;i--){const j=randomInt(i+1);[arr[i],arr[j]]=[arr[j],arr[i]];}return arr;}
export function seatCount(v:string){if(isBoardGame(v))return 2;return v==='够级'?6:v==='保皇'?5:(v==='跑得快'||v==='斗地主')?3:4;}
function score(g:Regional,c:number){return g.variant==='保皇' && c===g.mark?15:rank(c%54);}
function face(g:Regional,c:number){return isTiles(g.variant)?tileFace(c):score(g,c)===15?'特画':names[score(g,c)];}
export function regionalDeal(variant:string):Regional{
  if(!variants.includes(variant))throw Error('未知玩法');
  const n=seatCount(variant),hands:number[][]=Array.from({length:n},()=>[]);
  const mj:Mahjong={wall:[],missing:Array(n).fill(-1),melds:hands.map(()=>[]),wins:[],discard:-1,source:0,stage:variant==='血战到底'?'choose':'discard',claims:[],claimedWin:false};
  const g:Regional={variant,hands,turn:0,phase:'play',version:0,winner:-1,status:'首轮出牌',lastCards:[],leader:0,passed:[],order:[],pattern:null,first:true,
    emperor:-1,guard:-1,mark:-1,revealed:false,declare:false,opened:Array(n).fill(false),burner:-1,lastSpecial:'',mj};
  if(isBoardGame(variant)){g.board=createBoard(variant);g.status='等待落子';return g;}
  const deck=shuffle(Array.from({length:isTiles(variant)?variant==='血战到底'?108:136:isTeam(variant)?216:52},(_,i)=>i)
    .filter(c=>variant!=='跑得快'||![47,49,50,51].includes(c)));
  if(isTiles(variant)){
    for(let i=0;i<52;i++)hands[i%4].push(deck.pop()!);hands[0].push(deck.pop()!);mj.wall=deck;g.status=variant==='血战到底'?'定缺':'庄家出牌';
  }else{
    deck.forEach((c,i)=>hands[i%n].push(c));
    // Both local team tables reserve a three for the last play.
    if(isTeam(variant)&&hands.some(hand=>!hand.some(c=>rank(c%54)===0)))return regionalDeal(variant);
    if(variant==='保皇'){
      g.emperor=hands.findIndex(h=>h.includes(53));
      if(!appointments(g).length)return regionalDeal(variant);
      g.turn=g.emperor;g.appoint=true;g.status='皇帝选择三同牌册封';
    }else g.turn=variant==='跑得快'?hands.findIndex(h=>h.includes(0)):randomInt(n);
  }
  g.leader=g.turn;return g;
}
function appointments(g:Regional){
  const hand=g.hands[g.emperor];
  return hand.filter(c=>{
    if(c%54>=52||hand.filter(x=>x%54===c%54).length!==3)return false;
    if(rank(c%54)!==0)return true;
    const guardHand=g.hands.find((other,i)=>i!==g.emperor&&other.some(x=>x%54===c%54));
    return guardHand!.filter(x=>rank(x%54)===0).length>=2;
  });
}
function royalScore(g:Regional){
  return 6-(g.order.indexOf(g.guard)+1)-(g.order.indexOf(g.emperor)+1);
}
function heads(g:Regional){
  return g.order.length<2 && !!g.hands[(g.leader+3)%6]?.length;
}
function tributeDue(g:Regional){
  const debts:Tribute[]=[...(g.debts??[])];
  g.opened.forEach((open,i)=>{if(!open)debts.push({from:i,to:(i+3)%6,reason:'点贡',count:1});});
  debts.push({from:g.order[5],to:g.order[0],reason:'落贡',count:2},{from:g.order[4],to:g.order[1],reason:'落贡',count:1});
  return debts;
}
export function carryTribute(g:Regional,previous:Regional,defer=false){
  if(previous.phase!=='done'||previous.variant!=='够级'||g.variant!=='够级')return;
  const initial=defer?g.hands.map(hand=>[...hand]):null;
  const pending:NonNullable<Regional['pendingTribute']>=[];
  const priority=['闷贡','烧贡','点贡','落贡'];
  const original=g.hands.map(hand=>new Set(hand));
  g.transfers=[];
  for(const debt of tributeDue(previous).sort((a,b)=>priority.indexOf(a.reason)-priority.indexOf(b.reason))){
    const from=g.hands[debt.from],to=g.hands[debt.to];
    for(let i=0;i<debt.count;i++){
      const card=from.filter(c=>original[debt.from].has(c)&&score(g,c)>=12).sort((a,b)=>score(g,b)-score(g,a))[0];
      if(card===undefined)break;
      let returned:number|undefined;
      if(debt.reason==='落贡'){
        const refund=to.filter(c=>(score(g,c)!==0||to.filter(x=>score(g,x)===0).length>1)&&original[debt.to].has(c)&&from.some(x=>score(g,x)===score(g,c))).sort((a,b)=>score(g,a)-score(g,b))[0];
        if(refund===undefined)break;
        returned=refund;to.splice(to.indexOf(refund),1);original[debt.to].delete(refund);from.push(refund);
      }
      from.splice(from.indexOf(card),1);original[debt.from].delete(card);to.push(card);
      g.transfers.push({...debt,count:1});pending.push({from:debt.from,to:debt.to,card,refund:returned,debt:{...debt,count:1}});
    }
  }
  g.turn=g.leader=previous.order[0];
  if(initial&&pending.length){g.pendingTribute=pending;g.tributeLead=g.turn;g.turn=pending[0].from;g.hands=initial;g.transfers=[];g.status='等待进贡';}
}
function pokerShape(g:Regional,cards:number[]):Pattern|null{
  if(!cards.length)return null;
  if(g.variant==='跑得快')return patterns(cards).find(p=>beats(p,g.pattern))??null;
  const ranks=cards.map(c=>score(g,c));
  const glued=g.variant==='够级'&&ranks.some(r=>r<12);
  const regular=ranks.filter(r=>r<(glued?12:13));
  if(regular.some(r=>r!==regular[0]) || regular.includes(0)&&regular.length!==ranks.length)return null;
  const effective=(r:number,base:number)=>g.variant==='够级'&&r===12&&base<12?base:r;
  const sorted=ranks.map(r=>effective(r,regular[0]??r)).sort((a,b)=>b-a);
  const p={kind:'group',high:regular[0]??sorted[0],length:cards.length};
  if(!g.pattern)return p;
  const last=g.lastCards.map(c=>effective(score(g,c),g.pattern!.high)).sort((a,b)=>b-a);
  return sorted.length===last.length && sorted.every((v,i)=>v>last[i])?p:null;
}
function legal(g:Regional,cards:number[],burn=false):boolean{
  const h=g.hands[g.turn],p=pokerShape(g,cards);if(!p)return false;
  if(g.variant==='跑得快')return (!g.first||cards.includes(0));
  if(p.high===0 && cards.length!==h.length)return false;
  if(g.variant==='够级' && p.high===1 && !g.opened[g.turn] && h.some(c=>score(g,c)>1 && score(g,c)<13 && !cards.includes(c)))return false;
  if(g.variant==='够级' && (burn||g.burner===g.turn)){
    const rest=h.filter(c=>!cards.includes(c));
    const ranks=new Set(rest.filter(c=>score(g,c)<13).map(c=>score(g,c)));
    if(ranks.size>rest.filter(c=>score(g,c)>=13).length+1)return false;
  }
  if(g.variant==='够级' && g.burner===g.turn && cards.length!==h.length && !cards.some(c=>score(g,c)>=13))return false;
  if(g.variant==='够级' && g.pattern && heads(g) && (gouji(g.pattern)||g.lastCards.some(c=>score(g,c)>=13)) && g.turn!==(g.leader+3)%6 && !burn)return false;
  return true;
}
export function gouji(p:Pattern){return p.high>=12 || p.high===11&&p.length>=2 || p.high===10&&p.length>=2 || p.high===9&&p.length>=3 || p.high===8&&p.length>=4 || p.high===7&&p.length>=5;}
function suggestion(g:Regional, allowBurn=false):number[]|null{
  const h=[...g.hands[g.turn]].sort((a,b)=>score(g,a)-score(g,b));
  if(legal(g,h,allowBurn))return h;
  if(g.burner===g.turn){
    const joker=h.find(c=>score(g,c)>=13);
    if(joker!==undefined){
      const other=h.filter(c=>score(g,c)>0&&score(g,c)<13);
      for(const c of other){
        const mixed=[...other.filter(x=>score(g,x)===score(g,c)),joker];
        if(legal(g,mixed,allowBurn))return mixed;
      }
    }
  }
  const groups=new Map<number,number[]>();for(const c of h){const r=score(g,c);groups.set(r,[...(groups.get(r)||[]),c]);}
  for(const group of groups.values())for(let k=1;k<=group.length;k++)if(legal(g,group.slice(0,k),allowBurn))return group.slice(0,k);
  if(g.variant==='跑得快' && g.pattern && !['single','pair','triple','bomb'].includes(g.pattern.kind)){
    const need=g.pattern.length,chosen:number[]=[];
    function walk(start:number):number[]|null{
      if(chosen.length===need)return legal(g,chosen)?[...chosen]:null;
      for(let i=start;i<=h.length-(need-chosen.length);i++){chosen.push(h[i]);const r=walk(i+1);chosen.pop();if(r)return r;}return null;
    }
    return walk(0);
  }
  return null;
}
function next(g:Regional,from:number){for(let i=1;i<=g.hands.length;i++){const s=(from+i)%g.hands.length;if(g.hands[s].length)return s;}throw Error('无活动座位');}
export function won(g:Regional,s:number){
  if(isTiles(g.variant))return g.mj.wins.includes(s);
  if(g.variant==='保皇')return [g.emperor,g.guard].includes(s)?royalScore(g)>0:royalScore(g)<0;
  if(g.variant==='够级'){
    const points=g.order.reduce((sum,seat,i)=>sum+(seat%2===s%2?[2,1,0,0,-1,-2][i]:0),0);
    return points>0;
  }
  return g.winner===s;
}
function pokerMove(g:Regional,op:string,cards:number[]){
  const s=g.turn,h=g.hands[s];g.lastSpecial='';
  if(g.pendingTribute?.length){
    if(op!=='进贡')throw Error('请先进贡');
    const debt=g.pendingTribute.shift()!;
    const transfer=(from:number,to:number,card:number)=>{
      const index=g.hands[from].indexOf(card);if(index<0)throw Error('贡牌已更新');
      g.hands[from].splice(index,1);g.hands[to].push(card);
    };
    transfer(debt.from,debt.to,debt.card);
    if(debt.refund!==undefined)transfer(debt.to,debt.from,debt.refund);
    g.transfers!.push(debt.debt);g.turn=g.pendingTribute[0]?.from??g.tributeLead!;
    g.status=g.pendingTribute.length?'等待进贡':'进贡完成';return;
  }
  if(op==='宣点'){
    if(!canDeclare(g,cards))throw Error('请选择可宣点的够级牌');
    op='出牌';
  }
  if(g.appoint){
    if(op!=='册封'||cards.length!==1||!appointments(g).includes(cards[0]))throw Error('请选择持有三张的同花同点牌');
    g.shown=cards[0]%54;g.guard=g.hands.findIndex((hand,i)=>i!==s&&hand.some(c=>c%54===g.shown));
    g.mark=g.hands[g.guard].find(c=>c%54===g.shown)!;
    g.appoint=false;g.declare=true;g.turn=g.guard;g.status='等待侍卫选择';return;
  }
  if(g.declare){if(!['明保','暗保'].includes(op))throw Error('请选择身份显示方式');
    g.revealed=op==='明保';g.declare=false;g.turn=g.leader=g.emperor;g.status='皇帝首出';return;}
  if(op==='过'){
    if(!g.pattern || g.variant==='跑得快' && suggestion(g))throw Error('有可出的牌');
    g.passed.push(s);
  }else{
    const burn=op==='烧牌'&&g.variant==='够级'&&!!g.pattern&&heads(g)&&(gouji(g.pattern)||g.lastCards.some(c=>score(g,c)>=13))&&s!==(g.leader+3)%6;
    if(op!=='出牌'&&!burn)throw Error('无效操作');
    if(new Set(cards).size!==cards.length||!cards.every(c=>h.includes(c))||!legal(g,cards,burn))throw Error('这手牌不符合本桌规则');
    if(g.variant==='够级' && g.pattern){
      if(g.burner!==s){g.burner=-1;g.burnTarget=-1;}
      const held=g.hands[g.leader];
      if(held.length && held.every(c=>score(g,c)===0)){
        (g.debts??=[]).push({from:g.leader,to:s,reason:'闷贡',count:1});g.lastSpecial='men';
      }
    }
    if(burn){g.burnTarget=g.leader;g.burner=s;}
    g.pattern=pokerShape(g,cards);g.lastCards=[...cards];g.leader=s;g.passed=[];g.first=false;
    if(g.variant==='跑得快'&&g.pattern?.kind==='bomb')g.lastSpecial='drum';
    g.status=(s+1)+' 号位出牌';g.hands[s]=h.filter(c=>!cards.includes(c));
    if(burn){g.burner=s;g.lastSpecial='burn';g.status=(s+1)+' 号位烧牌';}
    if(cards.includes(g.mark)){g.revealed=true;g.lastSpecial='guard';}
    if(!g.hands[s].length){
      if(g.burner===s && (g.burnTarget??-1)>=0){(g.debts??=[]).push({from:g.burnTarget!,to:s,reason:'烧贡',count:1});g.burner=-1;}
      g.order.push(s);if(g.variant==='跑得快'||g.order.length===g.hands.length-1){
      g.order.push(...g.hands.map((_,i)=>i).filter(i=>!g.order.includes(i)));g.winner=g.order[0];g.phase='done';g.revealed=true;return;
    }}
  }
  g.turn=next(g,s);
  if(g.pattern && g.hands.every((h,i)=>!h.length||i===g.leader||g.passed.includes(i))){
    if(g.variant==='够级'&&heads(g)&&g.pattern.length>1&&gouji(g.pattern)&&g.lastCards.every(c=>score(g,c)<13))g.opened[g.leader]=true;
    g.turn=g.hands[g.leader].length?g.leader:next(g,g.leader);g.pattern=null;g.lastCards=[];g.passed=[];
  }
}
export function regionalMove(g:Regional,seat:number,a:RegionalAction){
  if(g.phase==='done'||seat!==g.turn)throw Error('请等待自己的回合');
  if(g.board){
    if(a.kind!=='board')throw Error('请在棋盘上落子');
    const next=takeBoardTurn(g.variant,g.board,seat,{from:a.from!,to:a.to!});
    g.turn=next.turn;g.status=next.status;g.lastSeat=seat;g.playedVersion=++g.version;
    if(next.winner!==null){g.phase='done';g.winner=next.winner;g.order=g.winner<0?[]:[g.winner,1-g.winner];}
    return;
  }
  const op=a.kind==='play'?'出牌':a.kind==='pass'?'过':a.value || '';
  const cards=a.cards??[];if(!Array.isArray(cards))throw Error('无效手牌');
  if(isTiles(g.variant))tileMove(g,op,cards);else pokerMove(g,op,cards);
  g.version++;
  if(isTiles(g.variant)&&op==='出牌')trackPrivateReady(g,seat,g.version);
  if(op==='出牌'||op==='宣点'||op==='烧牌'||op.startsWith('吃')||['碰','杠','补杠','暗杠'].includes(op)){g.playedVersion=g.version;g.lastSeat=seat;}
  if(g.lastSpecial==='burn'||g.lastSpecial==='guard'||g.lastSpecial==='drum')g.event={kind:g.lastSpecial,version:g.version};
}
export function regionBot(g:Regional):RegionalAction{
  if(g.board)return {kind:'board',...boardBot(g.variant,g.board,g.turn)};
  if(g.pendingTribute?.length)return {kind:'option',value:'进贡'};
  if(isTiles(g.variant)){const {op,cards}=tileBot(g);return {kind:'option',value:op,cards};}
  if(g.appoint)return {kind:'option',value:'册封',cards:[appointments(g)[0]]};
  if(g.declare)return {kind:'option',value:'暗保'};
  if(g.variant==='够级' && g.pattern && heads(g) && (gouji(g.pattern)||g.lastCards.some(c=>score(g,c)>=13)) && g.turn!==(g.leader+3)%6 && g.turn%2!==g.leader%2){
    const burn=suggestion(g,true);
    if(burn)return {kind:'option',value:'烧牌',cards:burn};
  }
  const cards=suggestion(g);return cards?{kind:'play',cards}:{kind:'pass'};
}
export function regionTimeout(g:Regional):RegionalAction{
  if(g.board)return regionBot(g);
  if(isTiles(g.variant)){
    if(g.mj.stage==='claim')return {kind:'pass'};
    if(g.mj.stage==='choose')return regionBot(g);
    const hand=g.hands[g.turn],missing=g.mj.missing[g.turn];
    const forced=hand.filter(c=>Math.floor(Math.floor(c/4)/9)===missing);
    return {kind:'play',cards:[Math.min(...(forced.length?forced:hand))]};
  }
  if(g.pendingTribute?.length||g.appoint||g.declare)return regionBot(g);
  if(g.pattern)return regionalHints(g)[0];
  const hand=[...g.hands[g.turn]].sort((a,b)=>score(g,a)-score(g,b)||a-b);
  const first=hand.find(c=>legal(g,[c]));
  // 憋三和续烧有时要求成组领出。
  return first===undefined?regionBot(g):{kind:'play',cards:[first]};
}
export function regionalView(g:Regional,s:number,hints?:RegionalAction[]){
  const tile=isTiles(g.variant);
  const ops=g.phase==='done'||s!==g.turn?[]:g.board?['落子']:tile?tileOps(g):g.pendingTribute?.length?['进贡']:g.appoint?['册封']:g.declare?['明保','暗保']:['出牌',...(g.pattern && (g.variant!=='跑得快'||!suggestion(g))?['过']:[]),...(g.variant==='够级'&&g.pattern&&heads(g)&&(gouji(g.pattern)||g.lastCards.some(c=>score(g,c)>=13))&&s!==(g.leader+3)%6&&(hints?hints.some(a=>a.value==='烧牌'):suggestion(g,true))?['烧牌']:[])];
  if(s===g.turn&&g.phase==='play'&&ops.includes('出牌')&&g.variant==='够级'&&!g.pattern&&!g.opened[s]){
    const groups=new Map<number,number[]>();for(const c of g.hands[s]){const n=score(g,c);groups.set(n,[...(groups.get(n)||[]),c]);}
    if([...groups.values()].some(cards=>canDeclare(g,cards)))ops.push('宣点');
  }
  const melds=tile?visibleMelds(g,s):undefined;
  const faceMap:Record<number,string>={};for(const c of [...g.hands[s],...g.lastCards])faceMap[c]=face(g,c);
  const shown=g.shown===undefined?'':' · '+['♠','♥','♣','♦'][g.shown%4]+names[rank(g.shown)]+'×3';
  const role=g.variant==='保皇'?' · 皇帝 '+(g.emperor+1)+' 号 · '+(g.revealed||s===g.guard?'侍卫 '+(g.guard+1)+' 号':'暗保'):'';
  const board=g.board?{width:g.board.width,height:g.board.height,cells:g.board.cells,initial:g.board.initial,
    moves:g.board.moves,legal:s===g.turn&&g.phase==='play'?boardSteps(g.variant,g.board,s):[]}:undefined;
  return {board,variant:g.variant,hand:g.hands[s],turn:g.declare&&s!==g.guard?-1:g.turn,phase:g.phase,counts:g.hands.map(h=>h.length),
    lastPattern:g.pattern,first:g.first,leader:g.leader,opened:g.opened[s],burner:g.burner,heads:g.variant==='够级'&&heads(g),
    status:g.status+role+shown,team:isTeam(g.variant),seat:s,version:g.version,last:g.lastCards,face:faceMap,ops,
    order:g.order,draw:g.phase==='done'&&!g.hands.some((_,i)=>won(g,i)),eligible:g.appoint&&s===g.emperor?appointments(g):[],
    emperor:g.variant==='保皇'?g.emperor:undefined, guard:g.variant==='保皇'&&(g.revealed||s===g.guard)?g.guard:undefined,
    declaring:g.declare,appointing:g.appoint,shown:g.shown,transfers:g.transfers??[],debts:g.phase==='done'&&g.variant==='够级'?tributeDue(g):[],
    rivers:tile?g.mj.rivers?.map(row=>row.map(tileFace)):undefined,meldFaces:melds?.map(row=>row.map(meld=>meld.map(c=>c<0?'麻将背':tileFace(c)))),
    privateReady:tile&&g.mj.readyAt?.[s]?{seq:g.mj.readyAt[s]}:undefined,
    melds,missing:tile?g.mj.missing:undefined,wins:tile?g.mj.wins:undefined,
    lastSeat:g.lastSeat??(g.playedVersion?(tile?g.mj.source:g.leader):null),winner:g.winner,won:g.phase==='done'&&won(g,s),playedVersion:g.playedVersion??0,special:g.event?.kind==='men'?undefined:g.event?.kind,specialVersion:g.event?.version};
}

function canDeclare(g:Regional,cards:number[]){
  const p=pokerShape(g,cards);
  return g.variant==='够级'&&!g.pattern&&!g.opened[g.turn]&&heads({...g,leader:g.turn})&&!!p&&p.length>1&&gouji(p)&&cards.every(c=>score(g,c)<13)&&legal(g,cards);
}

export function regionalHints(g:Regional):RegionalAction[]{
  if(g.board)return [];
  if(isTiles(g.variant)||g.appoint||g.declare||g.pendingTribute?.length)return [regionBot(g)];
  const hand=g.hands[g.turn];
  if(g.variant==='跑得快'){
    const plays=cardHints(hand,g.pattern,c=>!g.first||c.includes(0));
    return plays.length?plays.map(cards=>({kind:'play',cards})):[{kind:'pass'}];
  }
  const groups=Array.from({length:16},()=>[] as number[]);
  for(const c of hand)groups[score(g,c)].push(c);
  const normal:RegionalAction[]=[],burns:RegionalAction[]=[];
  const burnAllowed=g.variant==='够级'&&g.pattern&&heads(g)&&(gouji(g.pattern)||g.lastCards.some(c=>score(g,c)>=13))&&g.turn!==(g.leader+3)%6;
  function add(cards:number[]){
    if(g.pattern&&cards.length!==g.pattern.length)return;
    if(legal(g,cards))normal.push({kind:'play',cards});
    else if(burnAllowed&&legal(g,cards,true))burns.push({kind:'option',value:'烧牌',cards});
  }
  const wildStart=g.variant==='够级'?12:13;
  // Treat glued twos and jokers as distinct ranks, but copies of the same printed card are interchangeable.
  for(let i=0;i<groups.length;i++){
    const group=groups[i];
    for(let n=1;n<=group.length;n++){
      const prefix=group.slice(0,n);
      function extend(from:number,cards:number[]){
        add(cards);
        for(let j=from;j<groups.length;j++){
          if(!g.pattern&&g.burner!==g.turn)continue;
          const max=g.pattern?Math.min(groups[j].length,g.pattern.length-cards.length):groups[j].length;
          for(let m=1;m<=max;m++)extend(j+1,[...cards,...groups[j].slice(0,m)]);
        }
      }
      extend(Math.max(i+1,wildStart),prefix);
    }
  }
  const sort=(a:RegionalAction,b:RegionalAction)=>{
    const x=a.cards!,y=b.cards!;
    if(!g.pattern&&x.length!==y.length)return x.length-y.length;
    const xs=x.map(c=>score(g,c)).sort((a,b)=>b-a), ys=y.map(c=>score(g,c)).sort((a,b)=>b-a);
    for(let i=0;i<xs.length;i++)if(xs[i]!==ys[i])return xs[i]-ys[i];
    return 0;
  };
  const options=[...normal.sort(sort),...burns.sort(sort)];
  return options.length?options:[{kind:'pass'}];
}
