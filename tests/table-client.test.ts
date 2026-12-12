import test from 'node:test';
import assert from 'node:assert/strict';
import {legalSelection} from '../client/assets/CardRules.ts';
import {regionalDeal,regionalView,regionalMove,regionBot} from '../server/regional.ts';

test('预判与服务器在四副牌和麻将各阶段接受同一手牌',()=>{
  for(const variant of ['保皇','够级','跑得快','血战到底','推倒胡']){
    const g=regionalDeal(variant);
    for(let turn=0;turn<45&&g.phase!=='done';turn++){
      const snapshot=regionalView(g,g.turn),move=regionBot(g);
      const op=move.kind==='play'?'出牌':move.kind==='pass'?'过':move.value!;
      assert.ok(legalSelection(snapshot,op,move.cards||[]),variant+' '+op);
      assert.equal(legalSelection(snapshot,'出牌',[999]),false);
      regionalMove(g,g.turn,move);
    }
  }
});
test('管牌、宣点和定缺预判过滤非法选牌',()=>{
  const one={hand:[0,1,4],seat:0,last:[8],lastPattern:{kind:'single',high:2,length:1}};
  assert.equal(legalSelection(one,'出牌',[4]),false);
  assert.equal(legalSelection({...one,last:[],lastPattern:null},'出牌',[0,1,4]),false);
  const gouji={variant:'够级',team:true,ops:['出牌','宣点'],hand:[36,37,38,12],seat:0,last:[],opened:false};
  assert.ok(legalSelection(gouji,'宣点',[36,37,38]));
  assert.equal(legalSelection(gouji,'宣点',[12]),false);
  const tiles={hand:[0,36],seat:0,ops:['出牌'],melds:[[]],missing:[0],last:[]};
  assert.equal(legalSelection(tiles,'出牌',[36]),false);
  assert.ok(legalSelection(tiles,'出牌',[0]));
});
