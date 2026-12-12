import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {database,command,state,login,identity} from '../server/room.ts';
import {playerIdentity,prepareLogout,resumePlayer,revokePlayer} from '../server/player-session.ts';

test('已有账号继承声音设置，更新一项、重复请求和旧版两项请求保留其他开关',async t=>{
  const db=await database();t.after(()=>db.close());const id=identity(await login(db));
  await db.query('UPDATE accounts SET sound=false,voice=null WHERE id=$1',[id]);
  assert.equal((await state(db,id)).voice,false);
  const update={kind:'audio',sound:false,music:false,voice:true} as const;
  for(let i=0;i<2;i++)await command(db,id,'new-audio',update);
  const result=await command(db,id,'legacy-audio',{kind:'audio',music:true,sound:false});
  assert.deepEqual([result.music,result.sound,result.voice],[true,false,true]);
});

test('退出撤销旧令牌，重新登录保留同一账户，其他设备凭据不能恢复该账号',async t=>{
  const db=await database();t.after(()=>db.close());
  const old=await login(db),id=await playerIdentity(db,old);
  const device=await prepareLogout(db,id,old);
  await revokePlayer(db,id,old);
  await assert.rejects(()=>playerIdentity(db,old),/重新登录/);
  await assert.rejects(()=>resumePlayer(db,randomUUID()),/失效/);
  const next=await resumePlayer(db,device);
  assert.equal(await playerIdentity(db,next),id);
  assert.equal((await state(db,id)).coins,10);
  await assert.rejects(()=>playerIdentity(db,old),/重新登录/);
});

test('音量存入账号，旧请求保留，越界拒绝且不改变资产',async t=>{
  const db=await database();t.after(()=>db.close());const id=identity(await login(db));
  const levels={master:44,music:0,sound:75,voice:91,muted:false};
  const cmd={kind:'audio',music:true,sound:false,voice:true,levels} as const;
  await command(db,id,'gain',cmd);
  await command(db,id,'old',{kind:'audio',sound:true,music:false});
  for(const n of [null,-1,101,1.2,'50',true]){
    await assert.rejects(command(db,id,randomUUID(),{...cmd,levels:{...levels,master:n as number}}),/音量/);
  }
  const result=await state(db,id);
  assert.deepEqual(result.levels,levels);assert.equal(result.coins,10);
});
