import assert from 'node:assert/strict';
import test from 'node:test';
import {feedback} from '../client/assets/PlayFeedback.ts';
import {tileFace} from '../server/mahjong.ts';
import {regionalDeal,regionalView,regionBot,regionTimeout} from '../server/regional.ts';
import {applyTurn} from '../server/turn-event.ts';

const ready=[0,4,8,12,16,20,24,28,32,36,37,38,40];
function table(hand:number[],others:number[][]=[[],[],[]],variant='推倒胡'){
  const g=regionalDeal(variant);
  g.hands=[hand,...others];g.turn=0;g.mj.stage='discard';g.mj.wall=[99,103];
  return g;
}

test('34种弃牌的真人、AI与超时语音均取自公开牌，暗手与补摸牌不进入反馈',()=>{
  for(let tile=0;tile<34;tile++)for(const source of ['manual','automatic','timeout'] as const){
    const id=tile*4+1,g=table([id]);
    const move=source==='manual'?{kind:'play',cards:[id]}:source==='automatic'?regionBot(g):regionTimeout(g);
    const event=applyTurn(g,0,move,source);
    assert.deepEqual(event.faces,[tileFace(id)]);
    assert.deepEqual(event.cards,[id]);assert.deepEqual(feedback(event,true).voices,['tile-'+tile]);
  }
  const dark=table([0,1,2,3,4]);
  const e=applyTurn(dark,0,{kind:'option',value:'暗杠'},'manual');
  assert.deepEqual(e.cards,[]);assert.deepEqual(feedback(e,true).voices,['concealed-kong']);
  for(const bad of [-1,136,0.5])assert.deepEqual(feedback({kind:'play',cards:[bad]},true).voices,[]);
});

test('听牌仅在本人的弃牌进入听牌时提醒；重复、缺门、暗手与其他席位均不触发',()=>{
  const g=table([...ready,132]);
  const act=()=>applyTurn(g,0,{kind:'play',cards:[132]},'manual');
  const first=act();
  assert.deepEqual(regionalView(g,0).privateReady,{seq:first.seq});
  assert.deepEqual(feedback(first,true,undefined,first.seq).voices,['tile-33','ready']);
  assert.deepEqual(feedback(first,true,undefined,first.seq).sounds,['ready-chime']);
  assert.ok(!JSON.stringify(first).includes('ready'));assert.deepEqual(first.effects,[]);
  for(const seat of [1,2,3]){
    assert.equal(regionalView(g,seat).privateReady,undefined);
    assert.deepEqual(feedback(first,true).voices,['tile-33']);
  }
  // Progress through ordinary turns, keeping the original hand tenpai.
  g.mj.wall=[123,132,104,100];
  for(let s=1;s<=3;s++)applyTurn(g,s,{kind:'play',cards:[g.hands[s].at(-1)!]},'automatic');
  const second=act(),marker=regionalView(g,0).privateReady;
  assert.equal(marker?.seq,first.seq);
  assert.deepEqual(feedback(second,true,undefined,marker?.seq).voices,['tile-33']);

  const missing=table([...ready,72],[[],[],[]],'血战到底');missing.mj.missing[0]=0;
  applyTurn(missing,0,{kind:'play',cards:[0]},'manual');
  assert.equal(regionalView(missing,0).privateReady,undefined);

  // Four known copies of East are accounted for. A fifth cannot complete its pair.
  const dead=table([111,132]);dead.mj.melds[0]=[[108,109,110],[0,4,8],[12,16,20],[24,28,32]];
  applyTurn(dead,0,{kind:'play',cards:[132]},'manual');
  assert.equal(regionalView(dead,0).privateReady,undefined);
});

test('胡牌和放铳用各自视角，血战先胡继续打，流局与正常结束分别收尾',()=>{
  const self=table([...ready,41]);
  const selfWin=applyTurn(self,0,{kind:'option',value:'自摸'},'manual');
  assert.deepEqual(feedback(selfWin,true).voices,['self-win','round-end']);
  assert.deepEqual(feedback(selfWin,true).sounds,['end-chime']);
  const claim=table([41],[[...ready],[],[]]);
  applyTurn(claim,0,{kind:'play',cards:[41]},'manual');
  const win=applyTurn(claim,1,{kind:'option',value:'胡'},'manual');
  for(const seat of [0,1,2,3]){
    const result=feedback(win,true,undefined,undefined,seat);
    assert.deepEqual(result.voices,[seat===0?'dealt-in':'discard-win','round-end']);assert.equal(result.win,true);
  }
  assert.deepEqual(feedback({kind:'option',label:'胡',cards:[]},true).voices,['ordinary-win']);
  const blood=table([...ready,41],[[],[],[]],'血战到底');
  const first=applyTurn(blood,0,{kind:'option',value:'自摸'},'manual');
  assert.equal(blood.phase,'play');assert.deepEqual(feedback(first,true).voices,['self-win']);
  const draw=table([132]);draw.mj.wall=[];
  const end=applyTurn(draw,0,{kind:'play',cards:[132]},'automatic');
  assert.deepEqual(feedback(end,true).voices,['tile-33','draw-game']);
  assert.deepEqual(feedback(end,true).sounds,['end-chime']);
});

test('补杠待决期间不播已成杠，放弃抢杠与抢杠胡分别按最终裁决播报',()=>{
  const g=table([41,84],[[0,4,8,12,16,20,24,28,32,48,49,36,44],[],[]]);g.mj.melds[0]=[[40,42,43]];
  const start=applyTurn(g,0,{kind:'option',value:'补杠',cards:[41]},'manual');
  assert.equal(start.pending,true);assert.deepEqual(feedback(start,true).voices,[]);
  const allowed=structuredClone(g),pass=applyTurn(allowed,1,{kind:'pass'},'manual');
  assert.deepEqual(feedback(pass,true).voices,['pass','added-kong']);
  const win=applyTurn(g,1,{kind:'option',value:'胡'},'manual');
  assert.deepEqual(feedback(win,true).voices,['rob-win','round-end']);
  for(const [op,hand,cue] of [['吃1',[0,8,36],'chi'],['碰',[5,6,36],'peng'],['杠',[5,6,7,36],'open-kong']] as const){
    const m=table([4],[[...hand],[],[]]);applyTurn(m,0,{kind:'play',cards:[4]},'manual');
    const meld=applyTurn(m,1,{kind:'option',value:op},'manual');
    assert.deepEqual(feedback(meld,true).voices,[cue]);
  }
});
