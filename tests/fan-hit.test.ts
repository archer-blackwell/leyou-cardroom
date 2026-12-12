import test from 'node:test';
import assert from 'node:assert/strict';
import {handAt} from '../client/assets/FanHit.ts';

test('the visible index owns the touch even inside an adjacent card’s padded edge',()=>{
  const row=Array.from({length:22},(_,i)=>({x:i*15,y:20,w:44,h:62,angle:0}));
  for(const [i,card] of row.entries()){
    assert.equal(handAt(row,card.x+1,24),card);
    assert.equal(handAt(row,card.x+12,40),card);
    assert.equal(handAt(row,card.x+7,14),card);
    if(i)assert.equal(handAt(row,card.x-1,24),row[i-1]);
  }
  assert.equal(handAt(row,-6,40),row[0]);assert.equal(handAt(row,-8,40),undefined);
  row[3].y=0;row[3].angle=2;
  assert.equal(handAt(row,48,8),row[3]);assert.equal(handAt(row,46,-4),row[3]);
});