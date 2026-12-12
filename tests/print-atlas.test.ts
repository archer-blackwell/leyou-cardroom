import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isTileFace,pip,printedRank,tileFaceRows} from '../client/assets/Hand.ts';

test('整图索引完整覆盖实体扑克牌、基本麻将、花牌和旧版牌背',()=>{
  const layout=JSON.parse(readFileSync(new URL('../client/assets/resources/tea/playing-pieces.json',import.meta.url),'utf8'));
  const image=readFileSync(new URL('../client/print/'+layout.image,import.meta.url));
  for(const name of ['poker.png','tiles.png',layout.image]){
    const bytes=readFileSync(new URL('../client/print/'+name,import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),layout.hashes[name]);
  }
  assert.equal(image.readUInt32BE(16),layout.width);
  assert.equal(image.readUInt32BE(20),layout.height);
  assert.ok(layout.width<=2048 && layout.height<=2048);
  const cards=Array.from({length:54},(_,id)=>printedRank(id)+pip(id));
  const tiles=tileFaceRows.flat().concat(Array.from('梅兰竹菊'));
  assert.deepEqual(Object.keys(layout.frames).sort(),cards.concat(tiles,['牌背','竹背','麻将背']).sort());
  for(const key of cards.concat('牌背','竹背'))assert.deepEqual(layout.frames[key].slice(2),[155,217]);
  for(const key of tiles.concat('麻将背')){
    assert.ok(isTileFace(key));
    assert.deepEqual(layout.frames[key].slice(2),[128,176]);
  }
  const cuts=[...Object.values(layout.frames) as number[][],layout.shadow as number[]];
  for(const [i,[x,y,w,h]] of cuts.entries()){
    assert.ok(x>=1&&y>=1&&x+w<layout.width&&y+h<layout.height);
    for(const [nx,ny,nw,nh] of cuts.slice(0,i))
      assert.ok(nx+nw<x||ny+nh<y||x+w<nx||y+h<ny,'图块或采样边界重叠');
  }
});

