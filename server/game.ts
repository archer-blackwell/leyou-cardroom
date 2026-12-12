import {cardHints} from './card-hints.ts';
import { randomInt } from 'node:crypto';
import { beats, patterns, rank, type Pattern } from '../shared/cards.ts';

export interface Game {
  trustSince?:Record<number,number>;forcedPass?:boolean;auto?:number[]; hands: number[][]; kitty: number[]; landlord: number; turn: number; drumVersion?:number;playedVersion?:number;lastSeat?:number;
  phase: 'bid' | 'double' | 'play' | 'done'; auction?:boolean; doubles?:number[]; bid: number; calls: number; multiplier: number;
  last: Pattern | null; lastCards: number[]; leader: number; winner: number; version: number;
}
export type Move = {kind:'option';value:string} | { kind: 'bid'; value: number } | { kind: 'play'; cards: number[] } | { kind: 'pass' };

export function deal(): Game {
  const cards = Array.from({ length: 54 }, (_, i) => i);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return { hands: [0, 1, 2].map(i => cards.slice(i * 17, i * 17 + 17)), kitty: cards.slice(51),
    landlord: -1, turn: randomInt(3), phase: 'bid', bid: 0, calls: 0, multiplier: 1,
    last: null, lastCards: [], leader: -1, winner: -1, version: 0 };
}

export function move(g: Game, seat: number, action: Move) {
  if (g.phase === 'done' || seat !== g.turn) throw Error('请等待自己的回合');
  if(g.phase==='double'){
    if(action.kind!=='option'||!['加倍','不加倍'].includes(action.value))throw Error('请选择是否加倍');
    (g.doubles??=[]).push(seat);
    if(action.value==='加倍')g.multiplier*=2;
    g.turn=(seat+1)%3;
    if(g.doubles.length===3){g.phase='play';g.turn=g.landlord;}
  } else if (g.phase === 'bid') {
    if(action.kind==='option'){
      if(!['不叫',g.bid?'抢地主':'叫地主'].includes(action.value))throw Error('叫地主操作无效');
      g.auction=true;
      action={kind:'bid',value:action.value==='不叫'?0:g.bid+1};
    }
    if (action.kind !== 'bid' || !Number.isInteger(action.value) || action.value < 0 || action.value > 3 ||
        (action.value !== 0 && action.value <= g.bid)) throw Error('叫分无效');
    if (action.value) { g.landlord = seat; g.bid = action.value; }
    if (++g.calls === 3 || g.bid === 3) {
      if (g.landlord < 0) {
        const version = g.version;
        Object.assign(g, deal(), { version: version + 1 });
        return;
      }
      g.phase = g.auction?'double':'play'; g.hands[g.landlord].push(...g.kitty); g.turn = g.landlord;
    } else g.turn = (seat + 1) % 3;
  } else {
    if (action.kind === 'pass') {
      if (!g.last) throw Error('首出不能过');
    } else if (action.kind === 'play') {
      if (!Array.isArray(action.cards) || !action.cards.every(c => g.hands[seat].includes(c))) throw Error('手牌无效');
      const choices = patterns(action.cards).filter(p => beats(p, g.last));
      // A run of four triples can also be interpreted as three triples with wings.
      const p = choices.find(p => p.kind === 'plane') ?? choices.at(-1);
      if (!p) throw Error('牌型无效或未压过上手');
      g.last = p; g.lastCards = [...action.cards]; g.leader = seat;g.playedVersion=g.version+1;g.lastSeat=seat;
      if (p.kind === 'bomb' || p.kind === 'rocket') {g.multiplier *= 2;g.drumVersion=g.version+1;}
      const played=new Set(action.cards);
      g.hands[seat] = g.hands[seat].filter(c => !played.has(c));
      if (!g.hands[seat].length) { g.phase = 'done'; g.winner = seat; }
    } else throw Error('请选择手牌');
    g.turn = (seat + 1) % 3;
    if (g.turn === g.leader) { g.last = null; g.lastCards = []; }
  }
  g.version++;
}

export function practiceMove(g: Game): Move {
  if(g.phase==='double')return {kind:'option',value:'不加倍'};
  if (g.phase === 'bid') return { kind: 'bid', value: g.bid ? 0 : 1 };
  const hand=[...g.hands[g.turn]].sort((a,b)=>rank(a)-rank(b));
  const legal=(cards:number[])=>patterns(cards).some(p=>beats(p,g.last));
  if(legal(hand))return {kind:'play',cards:hand};
  if(g.last && g.turn!==g.landlord && g.leader!==g.landlord)return {kind:'pass'};

  const groups:number[][]=Array.from({length:15},()=>[]);
  for(const c of hand)groups[rank(c)].push(c);
  const options:number[][]=[];
  for(const group of groups){
    for(let n=1;n<=Math.min(3,group.length);n++)options.push(group.slice(0,n));
    if(group.length===3){
      for(const other of groups){
        if(other!==group && other.length>0 && other.length<=2)options.push([...group,...other]);
      }
    }
  }
  for(const [width,minimum] of [[1,5],[2,3],[3,2]]){
    for(let first=0;first+minimum<=12;first++){
      const run:number[]=[];
      for(let r=first;r<12 && groups[r].length>=width;r++){
        run.push(...groups[r].slice(0,width));
        if(r-first+1>=minimum)options.push([...run]);
      }
    }
  }
  options.sort((a,b)=>b.length-a.length||rank(a[0])-rank(b[0]));
  const regular=options.find(legal);
  if(regular)return {kind:'play',cards:regular};
  const bomb=groups.find(group=>group.length===4 && legal(group));
  if(bomb)return {kind:'play',cards:bomb};
  if(groups[13].length&&groups[14].length && legal([52,53]))return {kind:'play',cards:[52,53]};
  return {kind:'pass'};
}

export function timeoutMove(g: Game): Move {
  if(g.phase==='double')return {kind:'option',value:'不加倍'};
  if (g.phase === 'bid') return {kind:'bid', value:0};
  if(g.last){const cards=cardHints(g.hands[g.turn],g.last)[0];return cards?{kind:'play',cards}:{kind:'pass'};}
  const card=[...g.hands[g.turn]].sort((a,b)=>rank(a)-rank(b)||a-b)[0];
  return {kind:'play',cards:[card]};
}

export function landlordOps(g:Game,seat:number){
  if(g.phase==='done'||g.turn!==seat)return [];
  if(g.phase==='double')return ['加倍','不加倍'];
  if(g.phase==='bid')return [g.bid?'抢地主':'叫地主','不叫'];
  return g.last?['出牌','过']:['出牌'];
}
