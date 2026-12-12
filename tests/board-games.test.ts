import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {boardSteps,createBoard,takeBoardTurn} from '../server/board-games.ts';
import {regionalDeal,regionalMove,regionalView,regionTimeout} from '../server/regional.ts';
import {defaultEconomy,setEconomy} from '../server/economy.ts';
import {command,database,identity,login,state} from '../server/room.ts';

test('五子棋拒绝重占和越权回合，横竖斜五连与边缘按格判断',()=>{
  for(const stride of [1,15,14,16]){
    const b=createBoard('五子棋'),s=stride===14?10:0;
    for(let i=0;i<4;i++)b.cells[s+i*stride]=1;
    const result=takeBoardTurn('五子棋',b,0,{from:-1,to:s+stride*4});
    assert.equal(result.winner,0);
  }
  const g=regionalDeal('五子棋');
  assert.throws(()=>regionalMove(g,1,{kind:'board',from:-1,to:0}),/回合/);
  regionalMove(g,0,{kind:'board',from:-1,to:0});
  assert.throws(()=>regionalMove(g,1,{kind:'board',from:-1,to:0}),/落子/);
  assert.equal(regionalView(g,0).board!.legal.length,0);
  assert.equal(regionalView(g,1).board!.legal.length,224);
  assert.equal(g.version,1);
  const b=createBoard('五子棋');for(const i of [12,13,14,15])b.cells[i]=1;
  assert.equal(takeBoardTurn('五子棋',b,0,{from:-1,to:16}).winner,null);
});

test('象棋验证蹩马腿、塞象眼、九宫、过河兵、炮隔子和将帅照面',()=>{
  const b=createBoard('象棋');
  assert.equal(boardSteps('象棋',b,0).length,44);
  const at=(x:number,y:number)=>y*9+x;
  b.cells.fill(0);b.cells[at(4,0)]=-1;b.cells[at(4,9)]=1;b.cells[at(4,5)]=5;
  const legal=(x:number,y:number,tx:number,ty:number)=>boardSteps('象棋',b,0).some(m=>m.from===at(x,y)&&m.to===at(tx,ty));
  assert.ok(!legal(4,5,5,5));assert.ok(legal(4,5,4,3));
  b.cells[at(1,8)]=4;b.cells[at(1,7)]=7;
  assert.ok(!legal(1,8,2,6));b.cells[at(1,7)]=0;assert.ok(legal(1,8,2,6));
  b.cells[at(2,7)]=3;b.cells[at(3,6)]=7;assert.ok(!legal(2,7,4,5));
  b.cells[at(2,5)]=3;assert.ok(!legal(2,5,0,3));
  b.cells[at(0,5)]=7;assert.ok(!legal(0,5,1,5));b.cells[at(0,4)]=7;assert.ok(legal(0,4,1,4));
  b.cells[at(8,8)]=6;b.cells[at(8,1)]=-5;assert.ok(!legal(8,8,8,1));
  b.cells[at(8,5)]=7;assert.ok(legal(8,8,8,1));b.cells[at(8,4)]=-7;assert.ok(!legal(8,8,8,1));
  b.cells[at(3,9)]=2;assert.ok(!legal(3,9,2,8));
});

test('跳棋星盘有121孔，十子入营，支持连续跨跳，不跳空格、不吃桥子',()=>{
  const b=createBoard('跳棋'),at=(q:number,r:number)=>(r+8)*17+q+8;
  assert.equal(b.cells.filter(c=>c!==null).length,121);
  assert.equal(b.cells.filter(c=>c===1).length,10);assert.equal(b.cells.filter(c=>c===-1).length,10);
  b.cells=b.cells.map(v=>v===null?null:0);
  b.cells[at(-2,0)]=1;b.cells[at(-1,0)]=-1;b.cells[at(1,0)]=1;
  const steps=boardSteps('跳棋',b,0).filter(m=>m.from===at(-2,0));
  assert.ok(steps.some(m=>m.to===at(2,0)));assert.ok(!steps.some(m=>m.to===at(-2,2)));
  const r=takeBoardTurn('跳棋',b,0,{from:at(-2,0),to:at(2,0)});
  assert.equal(r.winner,null);assert.equal(b.cells[at(-1,0)],-1);assert.equal(b.cells[at(1,0)],1);
  const finish=createBoard('跳棋');finish.cells=finish.initial.map(v=>v===null?null:v===-1?1:0);
  const goal=at(1,-5),before=at(1,-4);finish.cells[goal]=0;finish.cells[before]=1;
  assert.equal(takeBoardTurn('跳棋',finish,0,{from:before,to:goal}).winner,0);
});

test('三棋完整托管至终局，复盘从初始阵列逐手重建终局',()=>{
  for(const v of ['五子棋','象棋','跳棋']){
    const g=regionalDeal(v);let guard=501;
    while(g.phase==='play'&&guard--)regionalMove(g,g.turn,regionTimeout(g));
    assert.equal(g.phase,'done');
    const b=regionalView(g,0).board!,replay=[...b.initial];
    for(const m of b.moves){
      if(m.from!==-1){assert.equal(replay[m.from],m.piece);replay[m.from]=m.swapped?m.captured:0;}
      assert.equal(replay[m.to],m.captured);replay[m.to]=m.piece;
    }
    assert.deepEqual(replay,b.cells);assert.equal(b.moves.length,g.version);
  }
});

test('棋类真人同桌流转，版本校验与持久化复盘，缺席按时补位并保持练习隔离',async t=>{
  const db=await database();t.after(()=>db.close());
  const ids=await Promise.all([1,2].map(async()=>identity(await login(db))));
  for(const id of ids)await command(db,id,randomUUID(),{kind:'regional',variant:'五子棋',tier:0});
  const start=await state(db,ids[0]),other=await state(db,ids[1]);
  assert.ok(start.table?.id);assert.equal(start.table.id,other.table?.id);assert.equal(start.table.seats.length,2);
  const room=start.table.id;const bySeat:string[]=[];bySeat[start.table.seat]=ids[0];bySeat[other.table!.seat]=ids[1];
  let final;
  for(const [version,to] of [0,15,1,16,2,17,3,18,4].entries()){
    final=await command(db,bySeat[version%2],randomUUID(),{kind:'move',room,version,action:{kind:'board',from:-1,to}});
  }
  assert.deepEqual(final!.table!.result.amounts,[1,-1]);
  await assert.rejects(command(db,bySeat[0],randomUUID(),{kind:'move',room,version:8,action:{kind:'board',from:-1,to:4}}),/更新/);
  const finished=await state(db,bySeat[1]);assert.equal(finished.table!.phase,'done');
  assert.equal((finished.table as any).board.moves.length,9);
  await command(db,bySeat[0],randomUUID(),{kind:'regional',variant:'跳棋'});
  await db.query("UPDATE accounts SET queued_at=now()-interval '5 seconds' WHERE id=$1",[bySeat[0]]);
  const filled=await state(db,bySeat[0]);assert.equal(filled.table?.seats.length,2);assert.equal(filled.table?.practice,true);
  assert.equal(filled.table?.seats.filter(s=>s.bot).length,1);
});


test('终营占位时最后一步合法换子，不允许从营内继续借位、不损失棋子',()=>{
  const b=createBoard('跳棋'),i=(q:number,r:number)=>(r+8)*17+q+8;
  b.cells=b.initial.map(v=>v===null?null:v===-1?1:0);
  const blocker=i(2,-6),from=i(2,-4);b.cells[blocker]=-1;b.cells[from]=1;
  const steps=boardSteps('跳棋',b,0);
  assert.ok(!steps.some(m=>b.initial[m.from]===-1&&m.to===blocker));
  assert.ok(steps.some(m=>m.from===from&&m.to===blocker)); // jumps over the full row at r=-5
  assert.equal(takeBoardTurn('跳棋',b,0,{from,to:blocker}).winner,0);
  const move=b.moves[0];assert.equal(move.swapped,true);assert.equal(move.captured,-1);
  assert.equal(b.cells[from],-1);assert.equal(b.cells[blocker],1);
  assert.equal(b.cells.filter(v=>v===1).length,10);
});

test('被将时不可走无关棋，困毙方负，连续不应将的非法请求不改变盘面',()=>{
  const b=createBoard('象棋'),at=(x:number,y:number)=>y*9+x;
  b.cells.fill(0);b.cells[at(4,9)]=1;b.cells[at(3,0)]=-1;b.cells[at(4,3)]=-5;
  b.cells[at(0,8)]=5;b.cells[at(3,5)]=7;
  const before=[...b.cells];
  assert.throws(()=>takeBoardTurn('象棋',b,0,{from:at(0,8),to:at(0,7)}),/不能落子/);
  assert.deepEqual(b.cells,before);assert.equal(b.moves.length,0);
  assert.doesNotThrow(()=>takeBoardTurn('象棋',b,0,{from:at(0,8),to:at(4,8)}));
  b.cells.fill(0);b.cells[at(4,9)]=1;b.cells[at(4,0)]=-1;b.cells[at(4,5)]=-7;
  b.cells[at(3,7)]=-5;b.cells[at(5,7)]=-5;b.cells[at(1,8)]=-5;
  const end=takeBoardTurn('象棋',b,1,{from:at(1,8),to:at(0,8)});
  assert.equal(b.moves.at(-1)?.check,false);assert.equal(end.winner,1);
});

test('三渠道的真人入场、AI练习和补位快照保留开局茶席参数及实际台费',async t=>{
  const db=await database();t.after(()=>db.close());
  for(const [i,channel] of ['wechat','douyin','qq'].entries()){
    const level={name:channel+'棋席',base:2+i,minimum:5+i,fee:1+i};
    const tiers=[{...level,name:channel+'初席',base:1,minimum:1,fee:0},level,defaultEconomy.tiers[2]];
    await db.transaction(tx=>setEconomy(tx,channel,{tiers}));
    const ids=await Promise.all([0,1,2].map(async()=>identity(await login(db,'player',channel))));
    for(const id of ids.slice(0,2))await command(db,id,randomUUID(),{kind:'regional',variant:'象棋',tier:1});
    const a=await state(db,ids[0]);assert.equal(a.table?.tierName,level.name);
    assert.equal(a.table?.base,level.base);assert.equal(a.table?.minimum,level.minimum);
    assert.equal(a.table?.fee,level.fee);assert.equal(a.coins,10-level.fee);
    await db.transaction(tx=>setEconomy(tx,channel,{tiers:[tiers[0],{...level,name:'下一场'},tiers[2]]}));
    assert.equal((await state(db,ids[0])).table?.tierName,level.name);
    const user=ids[2];
    await command(db,user,randomUUID(),{kind:'regional',variant:'象棋',tier:1});
    await db.query("UPDATE accounts SET queued_at=now()-interval '6 seconds' WHERE id=$1",[user]);
    const filled=await state(db,user);
    assert.equal(filled.table?.tier,1);assert.equal(filled.table?.tierName,'下一场');assert.equal(filled.table?.fee,0);
    assert.equal(filled.table?.practice,true);assert.equal(filled.coins,10);
    await command(db,user,randomUUID(),{kind:'leave',room:filled.table!.id});
    const ai=await command(db,user,randomUUID(),{kind:'regional',variant:'五子棋',practice:true});
    assert.equal(ai.table?.tier,0);assert.equal(ai.table?.tierName,tiers[0].name);assert.equal(ai.table?.fee,0);
  }
});
