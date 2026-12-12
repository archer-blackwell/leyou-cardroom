import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
import {randomUUID} from 'node:crypto';
import jpeg from 'jpeg-js';
import {database,login,identity,command} from '../server/room.ts';
import {avatarRequest} from '../server/avatars.ts';

test('账号只能采用自己裁剪上传的头像，公开读取的是重新编码的方形缩略图',async t=>{
  const db=await database();
  const [token,other]=await Promise.all([login(db),login(db)]);
  const server=createServer(async(req,res)=>{
    try{if(!await avatarRequest(db,req,res)){res.writeHead(404);res.end();}}
    catch(e){res.writeHead(400);res.end(String(e));}
  });
  await new Promise<void>(ok=>server.listen(0,'127.0.0.1',ok));
  t.after(async()=>{await new Promise<void>(ok=>server.close(()=>ok()));await db.close();});
  const url='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  const post=(w:number,h:number)=>fetch(url+'/avatar',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'image/jpeg'},body:new Uint8Array(jpeg.encode({width:w,height:h,data:Buffer.alloc(w*h*4,218)}).data)});
  assert.equal((await post(32,64)).status,400);
  const result=await post(64,64);assert.equal(result.status,200);
  const {avatar}=await result.json();
  const actual=jpeg.decode(Buffer.from(await (await fetch(url+avatar)).arrayBuffer()));
  assert.equal(actual.width,144);assert.equal(actual.height,144);
  const edit={kind:'profile',name:'竹影听风',region:'山东',avatar,gender:'保密'} as const;
  assert.equal((await command(db,identity(token),randomUUID(),edit)).profile.avatar,avatar);
  await assert.rejects(command(db,identity(other),randomUUID(),edit),/头像/);
  await db.query('UPDATE accounts SET banned=true WHERE id=$1',[identity(token)]);
  assert.equal((await post(64,64)).status,400);
});