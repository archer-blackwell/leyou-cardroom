import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {TableSpeech,bubbleMs} from '../client/assets/TableSpeech.ts';
import {database,login,identity,command,state,watchState} from '../server/room.ts';

test('本地立即反馈与回声只播一次，两席气泡独立，过期消息不补播',()=>{
  const view=new TableSpeech(),now=123000;
  const msg={seat:0,cue:'say-ready',seq:'first',at:now};
  view.enter('room-a');
  assert.ok(view.accept(msg,'我听牌啦',now,now));
  assert.equal(view.accept(msg,'我听牌啦',now+15,now+25),false);
  assert.ok(view.accept({...msg,seq:'second',seat:1},'碰，好一张',now+100,now+110));
  assert.equal(view.bubbles.size,2);
  assert.ok(view.accept({...msg,seq:'third'},'慢慢摸，好牌来',now+300,now+320));
  view.clearSeat(0,'first');assert.equal(view.bubbles.get(0)?.seq,'third');
  assert.equal(view.accept({...msg,seq:'expired'},'我听牌啦',now,now+bubbleMs),false);
  view.enter('room-b');assert.equal(view.bubbles.size,0);
});

test('麻将语句唤醒同桌等候客户端，密集发送不覆盖，重试不重复',async t=>{
  const db=await database();t.after(()=>db.close());
  const ids=await Promise.all([0,1,2,3].map(async()=>identity(await login(db))));
  for(const id of ids)await command(db,id,randomUUID(),{kind:'regional',variant:'推倒胡'});
  const before=(await state(db,ids[2])).table!;
  const q=new URLSearchParams({room:before.id,version:String(before.version),presence:'0000',phrase:''});
  const watching=watchState(db,ids[2],q);
  const send=(who:number,cue:string,key:string)=>command(db,ids[who],key,{kind:'phrase',cue,room:before.id});
  await send(0,'say-ready','say-1');
  assert.equal((await watching).table!.phrase?.seq,'say-1');
  await Promise.all([send(1,'say-peng','say-2'),send(0,'say-ready','say-1')]);
  const same=await Promise.all(ids.map(id=>state(db,id)));
  const recent=same[0].table!.phrase!.recent!;
  assert.deepEqual(recent.map(p=>p.seq),['say-1','say-2']);
  assert.notEqual(recent[0].seat,recent[1].seat);
  for(const s of same)assert.deepEqual(s.table!.phrase!.recent,recent);
});
