export const tileType=(card:number)=>Math.floor(card/4);
const suit=(c:number)=>Math.floor(tileType(c)/9);
const names=['一','二','三','四','五','六','七','八','九'];
export function tileFace(c:number){
  const t=tileType(c);
  return t<27?names[t%9]+['万','筒','条'][suit(c)]:['东','南','西','北','中','发','白'][t-27];
}
export function isHu(cards:number[],missing:number){
  if(cards.length>14 || new Set(cards).size!==cards.length || cards.some(c=>!Number.isInteger(c)||c<0||c>=136) || cards.length%3!==2 || cards.some(c=>suit(c)===missing))return false;
  const count=Array<number>(34).fill(0);for(const c of cards)count[tileType(c)]++;
  if(cards.length===14 && count.every(n=>n%2===0))return true;
  function groups():boolean{
    const t=count.findIndex(n=>n>0);if(t<0)return true;
    if(count[t]>=3){count[t]-=3;const ok=groups();count[t]+=3;if(ok)return true;}
    if(t<27 && t%9<7 && count[t+1] && count[t+2]){
      count[t]--;count[t+1]--;count[t+2]--;const ok=groups();count[t]++;count[t+1]++;count[t+2]++;return ok;
    }
    return false;
  }
  for(let t=0;t<34;t++)if(count[t]>=2){count[t]-=2;const ok=groups();count[t]+=2;if(ok)return true;}
  return false;
}
export interface Mahjong {
  wall:number[]; missing:number[]; melds:number[][][]; wins:number[]; discard:number; source:number; rivers?:number[][];
  publicQuads?:number[][];discardWinners?:number[];readyAt?:number[];
  stage:'choose'|'discard'|'claim'; claims:{seat:number; options:string[]}[]; claimedWin:boolean; afterClaim?:boolean; upgrade?:{seat:number; meld:number; card:number};
}
export interface TileGame {variant:string;hands:number[][];turn:number;phase:string;status:string;lastCards:number[];mj:Mahjong;winner:number}
// Structural waits use only this seat's hand, revealed sets and the variant's tile inventory.
function oneTileFromHu(g:TileGame,seat:number){
  const hand=g.hands[seat],sets=g.mj.melds[seat],missing=g.mj.missing[seat];
  if(hand.length+3*sets.length!==13||hand.some(c=>suit(c)===missing))return false;
  const held=new Set([...hand,...sets.flat()]);
  const limit=g.variant==='血战到底'?108:136;
  for(let base=0;base<limit;base+=4){
    let id=base;
    while(id<base+4&&held.has(id))id++;
    if(id<base+4&&isHu([...hand,id],missing))return true;
  }
  return false;
}
export function trackPrivateReady(g:TileGame,seat:number,version:number){
  const readyAt=g.mj.readyAt??=g.hands.map(()=>0);
  if(g.phase==='done'||!oneTileFromHu(g,seat))readyAt[seat]=0;
  else if(!readyAt[seat])readyAt[seat]=version;
}
function next(g:TileGame,seat:number){
  do{seat=(seat+1)%4;}while(g.mj.wins.includes(seat));return seat;
}
function draw(g:TileGame,seat:number){
  if(!g.mj.wall.length || g.mj.wins.length>=3){g.phase='done';g.winner=g.mj.wins[0]??-1;g.status='本局结束';return;}
  g.mj.afterClaim=false;g.turn=seat;g.hands[seat].push(g.mj.wall.pop()!);g.mj.stage='discard';g.status=(seat+1)+' 号位摸牌';
}
function consume(hand:number[],types:number[]){
  return types.map(t=>{const index=hand.findIndex(c=>tileType(c)===t);if(index<0)throw Error('手牌不足');return hand.splice(index,1)[0];});
}
function claimQueue(g:TileGame){
  const m=g.mj,t=tileType(m.discard),q:Mahjong['claims']=[];
  for(let gap=1;gap<=3;gap++){
    const seat=(m.source+gap)%4,hand=g.hands[seat];
    if(m.wins.includes(seat))continue;
    if(isHu([...hand,m.discard],m.missing[seat]))q.push({seat,options:['胡']});
  }
  for(let gap=1;gap<=3;gap++){
    const seat=(m.source+gap)%4;
    if(m.wins.includes(seat)||suit(m.discard)===m.missing[seat])continue;
    const same=g.hands[seat].filter(c=>tileType(c)===t).length;
    const opts=same>=2?['碰']:[];if(same===3&&m.wall.length)opts.push('杠');
    if(opts.length)q.push({seat,options:opts});
  }
  if(g.variant==='推倒胡' && t<27){
    const seat=(m.source+1)%4,hand=g.hands[seat].map(tileType);
    const opts=[];
    for(let i=t-2;i<=t;i++)if(i>=0 && Math.floor(i/9)===Math.floor(t/9) && Math.floor((i+2)/9)===Math.floor(t/9)
       && [i,i+1,i+2].every(n=>n===t||hand.includes(n)))opts.push('吃'+(i%9+1));
    if(opts.length)q.push({seat,options:opts});
  }
  m.claims=q;
}
function showQuad(m:Mahjong,seat:number,index:number){
  (m.publicQuads??=m.melds.map(()=>[]))[seat].push(index);
}

export function visibleMelds(g:TileGame,viewer:number){
  return g.mj.melds.map((groups,seat)=>groups.map((group,index)=>
    seat===viewer||group.length!==4||g.mj.publicQuads?.[seat].includes(index)?[...group]:[-1,-1,-1,-1]));
}

function advance(g:TileGame){
  const m=g.mj;
  if(m.claimedWin)m.claims=m.claims.filter(c=>c.options.includes('胡'));
  if(m.claims.length){m.stage='claim';g.turn=m.claims[0].seat;return;}
  if(m.upgrade){
    const {seat,meld,card}=m.upgrade;delete m.upgrade;
    if(!m.claimedWin){m.melds[seat][meld].push(card);showQuad(m,seat,meld);draw(g,seat);return;}
  }
  draw(g,next(g,m.source));
}
export function tileOps(g:TileGame){
  const m=g.mj,h=g.hands[g.turn];
  if(m.stage==='choose')return ['缺万','缺筒','缺条'];
  if(m.stage==='claim')return [...m.claims[0].options,'过'];
  const ops=['出牌'];if(m.afterClaim)return ops;
  if(isHu(h,m.missing[g.turn]))ops.push('自摸');
  const quad=h.find(c=>suit(c)!==m.missing[g.turn] && h.filter(x=>tileType(c)===tileType(x)).length===4);
  if(m.wall.length && quad!==undefined)ops.push('暗杠');
  if(m.wall.length && h.some(c=>m.melds[g.turn].some(meld=>meld.length===3&&meld.every(x=>tileType(x)===tileType(c)))))ops.push('补杠');
  return ops;
}
export function tileMove(g:TileGame,op:string,cards:number[]){
  const m=g.mj,s=g.turn,h=g.hands[s];if(!tileOps(g).includes(op))throw Error('当前操作无效');
  if(m.stage==='choose'){m.missing[s]=['缺万','缺筒','缺条'].indexOf(op);
    g.turn=(s+1)%4;if(!g.turn){m.stage='discard';g.status='定缺完成';}return;}
  if(op==='胡'||op==='自摸'){m.wins.push(s);
    if(op==='胡')(m.discardWinners??=[]).push(s);
    if(g.variant==='推倒胡'||m.wins.length===3){g.phase='done';g.winner=m.wins[0];g.status='本局结束';return;}
    if(op==='自摸'){draw(g,next(g,s));return;}m.claimedWin=true;m.claims.shift();advance(g);return;}
  if(m.stage==='claim'){
    if(op==='过'){m.claims.shift();advance(g);return;}
    const t=tileType(m.discard);let types:number[];
    if(op.startsWith('吃')){const start=Math.floor(t/9)*9+Number(op.slice(1))-1;types=[start,start+1,start+2].filter(x=>x!==t);}
    else types=Array(op==='杠'?3:2).fill(t);
    if(m.rivers)m.rivers[m.source]=m.rivers[m.source].filter(c=>c!==m.discard);
    m.melds[s].push([...consume(h,types),m.discard]);m.claims=[];m.stage='discard';m.afterClaim=true;g.status=(s+1)+' 号位'+op;
    if(op==='杠'){showQuad(m,s,m.melds[s].length-1);draw(g,s);}return;
  }
  if(op==='补杠'||op==='暗杠'){
    const matches=(c:number)=>op==='暗杠'?suit(c)!==m.missing[s]&&h.filter(x=>tileType(x)===tileType(c)).length===4:
      m.melds[s].some(meld=>meld.length===3&&meld.every(x=>tileType(x)===tileType(c)));
    const c=cards.length?cards[0]:h.find(matches);
    if(cards.length>1||c===undefined||!h.includes(c)||!matches(c))throw Error('请选择可杠的牌');
    if(op==='暗杠'){m.melds[s].push(consume(h,Array(4).fill(tileType(c))));draw(g,s);return;}
    const meld=m.melds[s].findIndex(group=>group.length===3&&group.every(x=>tileType(x)===tileType(c)));
    h.splice(h.indexOf(c),1);m.upgrade={seat:s,meld,card:c};m.discard=c;m.source=s;m.claimedWin=false;m.discardWinners=[];
    g.lastCards=[c];claimQueue(g);m.claims=m.claims.filter(q=>q.options.includes('胡'));advance(g);return;
  }
  if(cards.length!==1 || !h.includes(cards[0]))throw Error('请选择一张麻将');
  if(h.some(c=>suit(c)===m.missing[s]) && suit(cards[0])!==m.missing[s])throw Error('请先打完定缺花色');
  m.discard=cards[0];h.splice(h.indexOf(m.discard),1);m.source=s;m.claimedWin=false;m.discardWinners=[];
  (m.rivers??=g.hands.map(()=>[]))[s].push(m.discard);
  g.lastCards=[m.discard];g.status=(s+1)+' 号位打出 '+tileFace(m.discard);claimQueue(g);advance(g);
}
export function tileBot(g:TileGame){
  const ops=tileOps(g),h=g.hands[g.turn],m=g.mj;
  if(m.stage==='choose'){const sums=[0,1,2].map(s=>h.filter(c=>suit(c)===s).length);return {op:ops[sums.indexOf(Math.min(...sums))],cards:[]};}
  if(m.stage==='claim')return {op:ops[0],cards:[]};
  if(ops.includes('自摸'))return {op:'自摸',cards:[]};
  const pool=h.filter(c=>suit(c)===m.missing[g.turn]);const allowed=pool.length?pool:h;
  const count=(c:number)=>h.filter(x=>tileType(c)===tileType(x)).length;
  const card=[...allowed].sort((a,b)=>count(a)-count(b))[0];
  return {op:'出牌',cards:[card]};
}
