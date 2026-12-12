import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {database,login,identity,state,command} from '../server/room.ts';

test('资料修改保留唯一昵称、地区与头像，竞争失败不会覆盖其他资料',async t=>{
  const db=await database();t.after(()=>db.close());
  const actors=await Promise.all([login(db),login(db)]).then(tokens=>tokens.map(identity));
  const edit={kind:'profile',name:'春山问茶',gender:'女',avatar:'guest4',region:'广东'} as const;
  const writes=await Promise.allSettled(actors.map(id=>command(db,id,randomUUID(),edit)));
  assert.equal(writes.filter(x=>x.status==='fulfilled').length,1);
  const owner=writes.findIndex(x=>x.status==='fulfilled');
  const winner=await state(db,actors[owner]);assert.equal(winner.profile.name,edit.name);
  assert.equal(winner.profile.avatar,'guest4');assert.equal(winner.profile.region,'广东');
  const loser=await state(db,actors[1-owner]);assert.equal(loser.profile.configured,false);
  await assert.rejects(command(db,actors[owner],randomUUID(),{...edit,region:''}),/地区/);
  await assert.rejects(command(db,actors[owner],randomUUID(),{...edit,avatar:'/avatar/'+'0'.repeat(64)+'.jpg'}),/头像/);
});