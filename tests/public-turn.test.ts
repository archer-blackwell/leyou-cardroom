import test from 'node:test';
import assert from 'node:assert/strict';
import {deal} from '../server/game.ts';
import {regionalDeal,regionalView,regionBot} from '../server/regional.ts';
import {applyTurn} from '../server/turn-event.ts';

test('扑克事件保留裁决中的牌型、实际张数及公开花色，不会随后一手清空',()=>{
  const g=deal();Object.assign(g,{phase:'play',turn:0,leader:0,last:null,hands:[[0,4,8,12,16,20],[32],[36]]});
  const e=applyTurn(g,0,{kind:'play',cards:[0,4,8,12,16]},'manual');
  assert.equal(e.label,'顺子');assert.equal(e.pattern?.kind,'straight');
  assert.deepEqual(e.faces,['♠3','♠4','♠5','♠6','♠7']);
  applyTurn(g,1,{kind:'pass'},'timeout');applyTurn(g,2,{kind:'pass'},'automatic');
  assert.equal(g.last,null);assert.equal(e.pattern?.length,5);
  const fast=regionalDeal('跑得快');fast.first=false;fast.turn=0;fast.hands[0]=[0,4,5,6,7];
  const bomb=applyTurn(fast,0,{kind:'play',cards:[4,5,6,7]},'automatic');
  assert.equal(bomb.label,'炸弹');assert.equal(bomb.special,'drum');assert.equal(bomb.source,'automatic');
});

test('保皇册封只公布明示的三同牌，暗保匿名、明保与打出特画公开人牌',()=>{
  const g=regionalDeal('保皇');
  const appoint=applyTurn(g,g.emperor,regionBot(g),'manual');
  assert.equal(appoint.label,'册封');assert.equal(appoint.faces!.length,3);assert.equal(new Set(appoint.faces).size,1);assert.deepEqual(appoint.cards,[]);
  const open=structuredClone(g);
  const dark=applyTurn(g,g.guard,{kind:'option',value:'暗保',cards:[g.mark]},'automatic');
  assert.equal(dark.seat,-1);assert.equal(dark.source,undefined);
  assert.deepEqual(dark.cards,[]);assert.deepEqual(dark.faces,[]);assert.equal(regionalView(g,g.emperor).guard,undefined);
  for(const k of ['fromSeat','toSeat','effectSeats'])assert.ok(!(k in dark));
  const reveal=applyTurn(open,open.guard,{kind:'option',value:'明保'},'manual');assert.equal(reveal.seat,open.guard);
  g.turn=g.guard;g.hands[g.guard]=[g.mark,0];
  const guard=applyTurn(g,g.guard,{kind:'play',cards:[g.mark]},'manual');
  assert.equal(guard.special,'guard');assert.ok(guard.effects!.includes('特画'));assert.equal(guard.seat,g.guard);
});

test('够级同时记录烧牌、被闷人、烧成，宣点与最终开点，进贡只公示已兑现的席位和贡种',()=>{
  const g=regionalDeal('够级');g.turn=0;g.hands=[[0,48],[53],[8],[12],[16],[20]];
  applyTurn(g,0,{kind:'play',cards:[48]},'manual');
  const burn=applyTurn(g,1,{kind:'option',value:'烧牌',cards:[53]},'manual');
  assert.ok(['烧牌','闷牌','烧成'].every(v=>burn.effects?.includes(v)));
  assert.equal(burn.fromSeat,0);assert.equal(burn.effectSeats?.['闷牌'],0);assert.deepEqual(burn.faces,['大王']);
  const next=regionalDeal('够级');next.turn=next.leader=0;
  next.hands=[[0,40,41],[1],[2],[3],[54],[55]];
  const announce=applyTurn(next,0,{kind:'option',value:'宣点',cards:[40,41]},'manual');
  assert.equal(announce.label,'宣点');assert.equal(announce.pattern?.length,2);
  for(let i=1;i<5;i++)applyTurn(next,i,{kind:'pass'},'automatic');
  const point=applyTurn(next,5,{kind:'pass'},'timeout');assert.equal(point.effectSeats?.['开点'],0);
  const tribute=regionalDeal('够级');tribute.turn=0;tribute.hands[0]=[53,0];tribute.transfers=[];tribute.tributeLead=2;
  tribute.pendingTribute=[{card:53,from:0,to:1,debt:{from:0,to:1,reason:'落贡',count:1}}];
  const given=applyTurn(tribute,0,{kind:'option',value:'进贡'},'automatic');
  assert.equal(given.reason,'落贡');assert.equal(given.toSeat,1);assert.ok(tribute.hands[1].includes(53));
  assert.deepEqual(given.faces,[]);assert.deepEqual(given.cards,[]);
});

function claim(op:string,hand:number[]){
  const g=regionalDeal('推倒胡');g.turn=0;g.hands=[[4],hand,[48,52],[64,68]];g.mj.wall=[133];
  applyTurn(g,0,{kind:'play',cards:[4]},'automatic');
  return {g,e:applyTurn(g,1,{kind:'option',value:op,cards:[135]},'manual')};
}
test('吃碰杠公示实际副露；暗杠牌面仅持牌者可见且杠后补牌保密',()=>{
  const chi=claim('吃1',[0,8,36]).e;
  assert.equal(chi.label,'吃');assert.deepEqual(chi.faces,['一万','二万','三万']);assert.equal(chi.fromSeat,0);
  const pung=claim('碰',[5,6,36]).e;
  assert.equal(pung.label,'碰');assert.deepEqual(pung.cards,[4,5,6]);
  const {e:quad,g}=claim('杠',[5,6,7,36]);
  assert.equal(quad.label,'明杠');assert.deepEqual(quad.cards,[4,5,6,7]);assert.ok(!quad.cards.includes(133));
  assert.deepEqual(regionalView(g,2).meldFaces![1][0],Array(4).fill('二万'));
  const dark=regionalDeal('推倒胡');dark.turn=0;dark.hands=[[4,5,6,7,0],[32],[36],[40]];dark.mj.wall=[133];
  const hidden=applyTurn(dark,0,{kind:'option',value:'暗杠',cards:[4]},'manual');
  assert.equal(hidden.hiddenCount,4);assert.deepEqual(hidden.faces,[]);assert.deepEqual(hidden.cards,[]);
  assert.deepEqual(regionalView(dark,1).melds![0][0],[-1,-1,-1,-1]);assert.deepEqual(regionalView(dark,1).meldFaces![0][0],Array(4).fill('麻将背'));
  assert.deepEqual(regionalView(dark,0).melds![0][0],[4,5,6,7]);
});

const ready=[0,4,8,12,16,20,24,28,32,36,37,38,40];
test('点炮和自摸只亮获胜者和牌，连续胡牌只汇总同一张弃牌',()=>{
  const g=regionalDeal('血战到底');g.turn=0;g.mj.stage='discard';
  g.hands=[[41],[...ready],[1,5,9,13,17,21,25,29,33,44,45,46,42],[48,52]];
  applyTurn(g,0,{kind:'play',cards:[41]},'manual');
  const one=applyTurn(g,1,{kind:'option',value:'胡'},'manual');
  const two=applyTurn(g,2,{kind:'option',value:'胡'},'manual');
  assert.equal(one.label,'点炮胡');assert.equal(one.winningFace,'二筒');assert.equal(one.fromSeat,0);
  assert.deepEqual(one.winners,[1]);assert.deepEqual(two.winners,[1,2]);assert.ok(two.effects!.includes('一炮多响'));
  assert.equal(one.cards.length,14);assert.ok(!one.cards.includes(42));assert.equal(two.cards.length,14);assert.ok(!two.cards.includes(40));
  const self=regionalDeal('推倒胡');self.turn=0;self.hands[0]=[...ready,41];
  const win=applyTurn(self,0,{kind:'option',value:'自摸'},'manual');
  assert.equal(win.label,'自摸');assert.equal(win.fromSeat,undefined);assert.equal(win.winningFace,'二筒');assert.equal(win.faces!.length,14);
});

test('补杠牌只来自已亮碰组与申报的第四张，可抢杠时保持待决态',()=>{
  const g=regionalDeal('推倒胡');g.turn=0;g.hands=[[41,84],[...ready],[120],[124]];
  g.mj.melds[0]=[[40,42,43]];g.mj.wall=[132];
  // Use a disjoint waiting hand that wins on a sequence, without owning any of the four quad tiles.
  g.hands[1]=[0,4,8,12,16,20,24,28,32,48,49,36,44];
  const quad=applyTurn(g,0,{kind:'option',value:'补杠',cards:[41]},'manual');
  assert.equal(quad.pending,true);assert.deepEqual(quad.faces,Array(4).fill('二筒'));
  const passGame=structuredClone(g),pass=applyTurn(passGame,1,{kind:'pass'},'manual');
  assert.equal(pass.effectSeats?.['补杠完成'],0);assert.deepEqual(regionalView(passGame,1).meldFaces![0][0],quad.faces);
  const win=applyTurn(g,1,{kind:'option',value:'胡'},'manual');
  assert.equal(win.label,'抢杠胡');assert.equal(win.fromSeat,0);assert.equal(g.mj.melds[0][0].length,3);
});
