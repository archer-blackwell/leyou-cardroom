import {rank,type Pattern} from '../shared/cards.ts';
import {move,type Game,type Move} from './game.ts';
import {tileFace} from './mahjong.ts';
import {gouji,isTiles,regionalMove,type Regional,type RegionalAction} from './regional.ts';

type Source='manual'|'automatic'|'timeout';
type Action=Move|RegionalAction;
export interface TableEvent {
  seq:number;at:number;kind:'play'|'pass'|'option';seat:number;value:string;cards:number[];special?:string;
  // Older saved event windows only have the fields above.
  source?:Source;label?:string;effects?:string[];faces?:string[];pattern?:Pattern;
  fromSeat?:number;toSeat?:number;winners?:number[];winningFace?:string;hiddenCount?:number;
  bid?:number;multiplier?:number;pending?:boolean;reason?:string;effectSeats?:Record<string,number>;
}
type NewEvent=TableEvent & {label:string;effects:string[];faces:string[]};
const suits=['♠','♥','♣','♦'];
const ranks=['3','4','5','6','7','8','9','10','J','Q','K','A','2','小王','大王'];
const names:Record<string,string>={
  single:'单张',pair:'对子',triple:'三张',bomb:'炸弹',rocket:'王炸','three-one':'三带一','three-two':'三带二',
  'four-singles':'四带二','four-pairs':'四带两对',straight:'顺子',pairs:'连对',plane:'飞机',
  'plane-singles':'飞机带单','plane-pairs':'飞机带对',
};
function pokerFace(c:number){
  const id=c%54;
  return (id<52?suits[id%4]:'')+ranks[rank(id)];
}
function effect(e:NewEvent,label:string,seat?:number){
  if(!e.effects.includes(label))e.effects.push(label);
  if(seat!==undefined)(e.effectSeats??={})[label]=seat;
}
function describeShape(e:NewEvent,pattern:Pattern|null,publicCards:number[]){
  if(!pattern)throw Error('缺少已判定的牌型');
  e.pattern={...pattern};e.cards=[...publicCards];e.faces=publicCards.map(pokerFace);
  e.label=pattern.kind==='group'?(['','单张','对子','三张'][pattern.length]||pattern.length+'张同点'):names[pattern.kind]||pattern.kind;
  if(pattern.kind==='bomb'||pattern.kind==='rocket')e.special='drum';
}
function describePoker(g:Regional,e:NewEvent,op:string,before:{debtCount:number;opened:boolean[];leader:number}){
  if(e.kind==='play'){
    describeShape(e,g.pattern,g.lastCards);
    if(g.variant==='够级'&&g.pattern&&(gouji(g.pattern)||g.lastCards.some(c=>rank(c%54)>=13)))effect(e,'够级牌');
    if(op==='烧牌'||op==='宣点'){e.label=op;effect(e,op);}
    if(op==='烧牌'){e.fromSeat=before.leader;e.special='burn';}
    if(g.variant==='保皇'&&e.cards.includes(g.mark)){effect(e,'特画',e.seat);e.special='guard';}
    for(const debt of (g.debts||[]).slice(before.debtCount)){
      const label=debt.reason==='闷贡'?'闷牌':'烧成';
      effect(e,label,debt.from);e.toSeat=debt.from;
      if(debt.reason==='闷贡'&&!e.special)e.special='men';
    }
  }else if(op==='册封'&&g.shown!==undefined){
    // Three matching printed cards are public, their deck-specific IDs and the fourth holder are private.
    e.faces=Array(3).fill(pokerFace(g.shown));
  }else if(op==='暗保'){
    e.seat=-1;delete e.source;
  }
  for(let i=0;i<g.opened.length;i++)if(!before.opened[i]&&g.opened[i])effect(e,'开点',i);
}
function applyTiles(g:Regional,e:NewEvent,action:RegionalAction,op:string){
  const m=g.mj,discard=m.discard,from=m.source,upgrade=m.upgrade;
  regionalMove(g,e.seat,action);
  if(upgrade&&!m.upgrade&&!m.claimedWin&&op==='过')effect(e,'补杠完成',upgrade.seat);
  if(op==='出牌'){e.cards=[m.discard];e.faces=[tileFace(m.discard)];return;}
  if(op==='暗杠'){e.hiddenCount=4;return;}
  if(op.startsWith('吃')||op==='碰'||op==='杠'){
    e.label=op.startsWith('吃')?'吃':op==='杠'?'明杠':'碰';e.fromSeat=from;
    e.cards=[...m.melds[e.seat].at(-1)!].sort((a,b)=>a-b);
  }else if(op==='补杠'){
    if(m.upgrade)e.pending=true;
    const face=m.discard;
    const pung=m.melds[e.seat].find(group=>Math.floor(group[0]/4)===Math.floor(face/4))!;
    e.cards=pung.includes(face)?[...pung]:[...pung,face];
  }else if(op==='自摸'||op==='胡'){
    const self=op==='自摸',hand=[...g.hands[e.seat]];
    const winningCard=self?hand.at(-1)!:discard;
    e.label=self?'自摸':upgrade?'抢杠胡':'点炮胡';
    e.winningFace=tileFace(winningCard);
    if(!self){e.fromSeat=from;hand.push(discard);}
    e.winners=self?[e.seat]:[...(m.discardWinners||[e.seat])];
    effect(e,e.label);if(e.winners.length>1)effect(e,'一炮多响');
    e.cards=hand.sort((a,b)=>a-b);
  }
  e.faces=e.cards.map(tileFace);
}

// Resolve one legal turn and build its broadcast before another seat can change the board.
export function applyTurn(g:Game|Regional,seat:number,action:Action,source:Source):TableEvent{
  const value='value' in action?String(action.value??''):'';
  const op=action.kind==='play'?'出牌':action.kind==='pass'?'过':action.kind==='bid'?(value==='0'?'不叫':'bid' in g&&g.bid?'抢地主':'叫地主'):value;
  const kind=op==='过'?'pass':['出牌','烧牌','宣点'].includes(op)?'play':'option';
  const e:NewEvent={seq:g.version+1,seat,kind,value:action.kind==='option'||action.kind==='bid'?value:'',cards:[],at:Date.now(),source,
    label:op==='过'?'不出':op,effects:[],faces:[]};
  if(!('variant' in g)){
    move(g,seat,action as Move);
    if(kind==='play')describeShape(e,g.last,g.lastCards);
    if(['叫地主','抢地主','不叫'].includes(op))e.bid=op==='不叫'?0:g.bid;
    if(op==='加倍'||op==='不加倍'||e.special==='drum')e.multiplier=g.multiplier;
  }else if(g.board){
    regionalMove(g,seat,action as RegionalAction);
    e.label='落子';e.value='落子';
  }else if(isTiles(g.variant)){
    applyTiles(g,e,action as RegionalAction,op);
    if(g.phase==='done')effect(e,g.winner<0?'流局':'本局结束');
  }else{
    const before={debtCount:g.debts?.length||0,opened:[...g.opened],leader:g.leader};
    const tribute=op==='进贡'?g.pendingTribute?.[0]:undefined;
    regionalMove(g,seat,action as RegionalAction);
    describePoker(g,e,op,before);
    if(tribute){
      e.fromSeat=tribute.from;e.toSeat=tribute.to;e.reason=tribute.debt.reason;
      // The transfer and reason are public. The transferred cards are visible to the two holders.
      effect(e,tribute.debt.reason,tribute.from);
    }
  }
  e.seq=g.version;return e;
}
