import {test} from 'node:test';
import assert from 'node:assert/strict';
import {face,handGroups,visibleHand,printedRank} from '../client/assets/Hand.ts';
import {tileFace} from '../server/mahjong.ts';
import {handRack,cornerRatio,tapFan,strokeFan} from '../client/assets/Fan.ts';

test('四副牌切换理牌方式保持 216 张实体牌以及各组数量',()=>{
  const hand=Array.from({length:216},(_,i)=>i);
  const rank=handGroups({hand},false),suit=handGroups({hand},true);
  assert.equal(rank.length,15);
  assert.equal(rank.find(([s])=>s==='3')?.[1].length,16);
  assert.equal(suit.find(([s])=>s==='♠3')?.[1].length,4);
  for(const groups of [rank,suit])assert.deepEqual(groups.flatMap(([,ids])=>ids).sort((a,b)=>a-b),hand);
});
test('册封仅展示候选牌，麻将沿用服务端牌面',()=>{
  assert.deepEqual(handGroups({hand:[0,1,2],eligible:[1]},false),[['♥3',[1]]]);
  assert.deepEqual(handGroups({hand:[1,2],melds:[],face:{1:'一万',2:'一万'}},true),[['一万',[1,2]]]);
});

test('批量收到弃牌事件时，旧弃张离开最新快照也能按实牌飞出',()=>{
  const snapshot={melds:[[],[],[],[]],face:{135:'白'}};
  for(let id=0;id<136;id++)assert.equal(face(id,snapshot),tileFace(id));
});

const deck=Array.from({length:216},(_,i)=>i*59%216);

test('斗地主17或20张全部在单行，四副牌43/44张逐张排两行，44张严格22+22',()=>{
  for(const width of [304,344,359,374,414])for(const bySuit of [false,true]){
    for(const count of [17,20,43,44]){
      const hand=deck.slice(0,count),groups=visibleHand({hand},bySuit);
      for(const selected of [[],hand,hand.filter((_,i)=>i%3===0)]){
        const rack=handRack(groups,selected,width,count>20?'team':'poker',80);
        assert.deepEqual(rack.items.map(s=>s.id),groups.flatMap(([,ids])=>ids));
        const top=rack.items.filter(s=>s.row===0).length;
        if(count<=20)assert.equal(top,count);else assert.equal(Math.abs(top-(count-top)),count%2);
        for(const card of rack.items){
          assert.ok(card.x>=-.001&&card.x+rack.cardW<=width+.001);
          assert.ok(card.exposed+1e-7>=cornerRatio(card.rank)*rack.cardW+2);
        }
      }
    }
  }
});

test('六种竖屏均保留实测最宽10、A及王的完整角标及选中边缘',()=>{
  const device=[[320,568,64,32],[360,740,70,45],[375,667,70,28],[390,844,90,54],[430,932,95,54],[430,588,65,34]];
  const worst=[...Array.from({length:216},(_,i)=>i).filter(id=>['10','A','小王','大王'].includes(printedRank(id))),0,1,2,3];
  for(const [w,h,top,bottom] of device){
    const rack=handRack(visibleHand({hand:worst},false),worst,w-16,'team',Math.min(92,(h-bottom-top)*.14));
    assert.ok(rack.cardW*32/155>=8.5,'320窄屏的双行最宽角标组合保留至少8.5个逻辑像素字高');
    const end=h-bottom-54,start=end-rack.rows*rack.cardH-(rack.rows-1)*24;
    for(const card of rack.items){
      const y=start+card.row*(rack.cardH+24)-20;
      assert.ok(y>=start-28&&y+rack.cardH<=end+.001);
      const right=card.rank==='10'?36:card.rank.endsWith('王')?26:33;
      assert.ok(card.exposed>=rack.cardW*right/155+2);
    }
  }
});

test('两种排序下点任意一张3整组选中，实体保持原行，另一行位置固定，单张沉降可补选',()=>{
  const hand=[...deck.filter(id=>printedRank(id)!=='3').slice(0,40),0,1,2,3];
  for(const sort of [true,false]){
    const groups=visibleHand({hand},sort),initial=handRack(groups,[],359,'team',82);
    for(const first of initial.items.filter(s=>s.rank==='3')){
      const selected=tapFan(first,[],false).selected;
      assert.deepEqual(new Set(selected),new Set([0,1,2,3]));
      const marked=handRack(groups,selected,359,'team',82);
      assert.equal(marked.items.filter(s=>s.marked).length,4);
      assert.deepEqual(marked.items.map(s=>[s.id,s.row]),initial.items.map(s=>[s.id,s.row]));
      assert.equal(marked.cardW,initial.cardW);
      for(const slot of marked.items.filter(s=>!marked.items.some(other=>other.row===s.row&&other.marked))){
        assert.equal(slot.x,initial.items.find(s=>s.id===slot.id)!.x);
      }
      const off=tapFan(marked.items.find(s=>s.id===2)!,selected,false).selected;
      const revised=handRack(groups,off,359,'team',82);
      assert.equal(revised.items.filter(s=>s.marked).length,3);
      assert.deepEqual(new Set(tapFan(revised.items.find(s=>s.id===2)!,off,false).selected),new Set(selected));
    }
  }
});

test('提示按物理 ID 上浮，横滑连续反选；册封、麻将仅提交一个合法实体',()=>{
  const groups=visibleHand({hand:[16,70,124,17,71,125,18,19]},false);
  const ids=[16,17,18],rack=handRack(groups,ids,359,'team',80);
  assert.deepEqual(new Set(rack.items.filter(s=>s.marked).map(s=>s.id)),new Set(ids));
  const current=new Set(ids);
  for(const id of [17,18])strokeFan(current,[id],true,false);
  assert.deepEqual([...current],[16]);
  const slot=rack.items.find(s=>s.id===17)!;
  assert.ok(tapFan(slot,[16],false,[16]).rejected);
  assert.deepEqual(tapFan(slot,[16],false,[16,17]).selected,[17]);
  const tiles=handRack(visibleHand({hand:Array.from({length:14},(_,i)=>i),melds:[]},false),[0],359,'tiles',80);
  assert.equal(tiles.items.length,14);assert.ok(tiles.items.every(s=>s.exposed>=tiles.cardW));
  assert.deepEqual(tapFan(tiles.items[1],[0],true).selected,[1]);
});

test('同点角标只注记每个连续段的首张，理牌和出牌后剩余实体连续填位',()=>{
  const hand=[0,1,2,3,4,5,6,7,8],groups=visibleHand({hand},false);
  const rack=handRack(groups,[],359,'poker',80),picks=rack.items.filter(s=>s.count);
  assert.deepEqual(picks.map(s=>s.count),[4,4]);
  const left=handRack(visibleHand({hand:hand.filter(n=>n>=4)},false),[],359,'poker',80);
  assert.equal(left.items.length,5);assert.equal(left.items.filter(s=>s.count).length,1);
  assert.ok(left.items.every((s,i)=>!i||s.x>left.items[i-1].x));
});

test('横屏斗地主与保皇扇面保留角标且选牌不挤动另一行',()=>{
  for(const span of [598,700,940])for(const count of [17,44]){
    const hand=Array.from({length:count},(_,i)=>i);
    const groups=visibleHand({hand},false);
    const layout=(selected:number[])=>handRack(groups,selected,span,count===44?'team':'poker',count===44?78:108);
    const rack=layout([]),index=rack.items.findIndex(c=>c.sameRank.length===4&&c.row===0);
    const picked=tapFan(rack.items[index],[],false).selected;
    const active=layout(picked);
    assert.equal(picked.length,4);
    assert.equal(active.rows,count===44?2:1);
    assert.equal(new Set(active.items.map(c=>c.id)).size,count);
    assert.deepEqual(active.items.filter(c=>c.row===1),rack.items.filter(c=>c.row===1));
    assert.ok(active.items[index].exposed>rack.items[index].exposed);
    for(const c of active.items){
      assert.ok(c.x>=-.001&&c.x+active.cardW<=span+.001);
      assert.ok(c.exposed>=cornerRatio(c.rank)*active.cardW+2);
    }
  }
});
