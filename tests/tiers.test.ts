import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {command,database,identity,login,state} from '../server/room.ts';
test('starting gift is funded and different stakes never fill each other’s queue',async t=>{
  const db=await database();t.after(()=>db.close());
  const ids=await Promise.all([1,2,3,4].map(async()=>identity(await login(db))));
  const id=identity(await login(db,'threshold'));
  assert.equal((await state(db,ids[0])).coins,10);
  await assert.rejects(command(db,id,randomUUID(),{kind:'match',tier:2}),/补给/);
  for(const user of ids)await command(db,user,randomUUID(),{kind:'gift'});
  for(const [i,user] of ids.entries())await command(db,user,randomUUID(),{kind:'match',tier:i===1?0:2});
  assert.equal((await state(db,ids[1])).waiting,true);
  const room=(await state(db,ids[0])).table!.id;
  const data=await db.query<{base:number}>("SELECT (terms->>'base')::int AS base FROM rooms WHERE id=$1",[room]);
  assert.equal(data.rows[0].base,20);
});
