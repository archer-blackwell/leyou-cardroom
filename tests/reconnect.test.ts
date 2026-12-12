import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {command,database,identity,login,state} from '../server/room.ts';

test('short ticket is debited on deal, and absent seat plays once until reconnected',async t=>{
  const db=await database();t.after(()=>db.close());
  const ids=await Promise.all([1,2,3].map(async()=>identity(await login(db,'threshold'))));
  await db.query('UPDATE accounts SET shorttickets=1,coins=0 WHERE id=$1',[ids[0]]);
  const join=(id:string,useTicket=false)=>command(db,id,randomUUID(),{kind:'match',useTicket});
  await assert.rejects(join(ids[0],true),/请先补给/);
  await db.query('UPDATE accounts SET coins=50 WHERE id=$1',[ids[0]]);
  assert.equal((await join(ids[0],true)).shorttickets,1);
  await join(ids[1]);const first=(await join(ids[2])).table!;
  assert.equal((await state(db,ids[0])).shorttickets,0);
  const seats=(await db.query<{seats:string[]}>('SELECT seats FROM rooms WHERE id=$1',[first.id])).rows[0].seats;
  const away=seats[first.turn],peer=seats[(first.turn+1)%3];
  await db.query("UPDATE rooms SET deadline=now()-interval '1 second' WHERE id=$1",[first.id]);
  const next=(await state(db,peer)).table!;
  assert.equal(next.version,first.version+1);
  const restored=(await state(db,away)).table!;assert.equal(restored.version,next.version);
  assert.equal((await state(db,peer)).table!.version,next.version);
});
