import assert from 'node:assert/strict';
import test from 'node:test';
import {deskOrder,deskSpread,feedback} from '../client/assets/PlayFeedback.ts';
import {usesVoice,voiceLines} from '../client/assets/Sound.ts';

test('every accepted pattern maps to an available spoken line in its gameplay pack',()=>{
  for(const kind of ['single','pair','triple','bomb','rocket','three-one','three-two','four-singles','four-pairs','straight','pairs','plane','plane-singles','plane-pairs']){
    const ev={kind:'play',cards:[0,1],pattern:{kind,high:11,length:2}};
    const effect=feedback(ev,false);
    assert.equal(effect.voices.length,1,kind);
    assert.ok(usesVoice('teaShort',voiceLines[effect.voices[0]]),kind);
    assert.equal(effect.slide,['straight','pairs','plane','plane-singles','plane-pairs'].includes(kind));
    assert.equal(!!effect.impact,['bomb','rocket'].includes(kind));
  }
  for(const [label,pack] of [['册封','teaRoyal'],['明保','teaRoyal'],['暗保','teaRoyal'],['进贡','teaGouji'],['宣点','teaGouji'],['烧牌','teaGouji'],['吃','teaMahjong'],['碰','teaMahjong'],['暗杠','teaMahjong'],['自摸','teaMahjong'],['点炮胡','teaMahjong'],['抢杠胡','teaMahjong']] as const){
    const effect=feedback({kind:'option',label,cards:[]},pack==='teaMahjong');
    assert.equal(effect.voices.length,1,label);
    assert.ok(usesVoice(pack,voiceLines[effect.voices[0]]),label);
    assert.equal(effect.win,['自摸','点炮胡','抢杠胡'].includes(label));
  }
  assert.deepEqual(feedback({kind:'play',cards:[0],label:'烧牌',effects:['烧牌','闷牌'],special:'burn'},false).voices,['burn','men']);
});
test('combinations retain every physical card, printed order and readable non-overlapping rows',()=>{
  assert.deepEqual(deskOrder([106,56,3,0,1],false),[0,1,56,3,106]);
  for(const n of [1,5,10,12,16,20,32,44])for(const width of [320,390,430]){
    const layout=deskSpread(n,width,94,5/7);
    assert.equal(layout.points.length,n);assert.ok(layout.totalH<=94.001);
    for(const [i,a] of layout.points.entries()){
      assert.ok(Math.abs(a.x)+layout.w/2<=width*.57/2+.01);
      for(const b of layout.points.slice(i+1))assert.ok(Math.abs(a.y-b.y)>=layout.h||Math.abs(a.x-b.x)>=layout.w);
    }
  }
});