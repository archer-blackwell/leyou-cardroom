import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import {adminRead,adminWrite,type Staff} from '../server/admin-service.ts';
import {database,command,login,identity,state,watchState} from '../server/room.ts';
import type {Materials} from '../server/materials.ts';

test('运营将材质发布到已开局的两端，配置持久、幂等且不影响对局和穿戴权益',async t=>{
  const db=await database();t.after(()=>db.close());
  const op:Staff={id:'制版运营',role:'operations'},support:Staff={id:'查询客服',role:'service'};
  const players=await Promise.all([login(db),login(db)]).then(tokens=>tokens.map(identity));
  const [first,second]=players;
  await command(db,first,randomUUID(),{kind:'buy',sku:'wood-board',currency:'coins'});
  for(const id of players)await command(db,id,randomUUID(),{kind:'regional',variant:'五子棋'});
  const initial=await Promise.all(players.map(id=>state(db,id)));
  assert.equal(initial[0].table?.id,initial[1].table?.id);
  const {config}=await adminRead(db,op,'materials') as {config:Materials};
  assert.equal(config.version,0);assert.equal(config.piece.xiangqi,'agate-ink');
  config.face.mahjong='celadon';config.board.gomoku='marble';config.skins['wood-board']='rosewood';
  const publish={action:'saveMaterials',key:randomUUID(),config,reason:'核对局内更新'};
  await assert.rejects(adminWrite(db,support,publish),/无权/);
  const bad=structuredClone(config);bad.piece.gomoku='https://example.com/chips.png';
  await assert.rejects(adminWrite(db,op,{...publish,config:bad}),/资源库/);
  const incomplete=structuredClone(config);delete incomplete.board.gomoku;
  await assert.rejects(adminWrite(db,op,{...publish,config:incomplete}),/不完整/);
  const query=(view:typeof initial[number])=>{
    const table=view.table!;
    return new URLSearchParams({room:table.id,version:''+table.version,outfit:table.outfitKey,phrase:'',presence:'00'});
  };
  const watches=players.map((id,i)=>watchState(db,id,query(initial[i])));
  await sleep(40);
  await adminWrite(db,op,publish);
  const updated=await Promise.all(watches);
  for(const [i,view] of updated.entries()){
    assert.equal(view.table?.version,initial[i].table!.version);
    assert.equal(view.table?.id,initial[i].table!.id);assert.deepEqual(view.table?.events,initial[i].table!.events);
    assert.notEqual(view.table?.outfitKey,initial[i].table!.outfitKey);
    assert.deepEqual(view.materials,{...config,version:1});
    assert.deepEqual(view.bag,initial[i].bag);assert.deepEqual(view.equipped,initial[i].equipped);
    assert.equal(view.coins,initial[i].coins);
  }
  assert.equal(updated[0].equipped.board,'wood-board');assert.equal(updated[1].equipped.board,undefined);
  // A device that was between requests when the update arrived catches it with its previous outfit key.
  assert.equal((await watchState(db,first,query(initial[0]))).materials.version,1);
  await adminWrite(db,op,publish);
  await assert.rejects(adminWrite(db,op,{...publish,key:randomUUID()}),/刷新/);
  assert.equal((await state(db,second)).materials.version,1);
});
