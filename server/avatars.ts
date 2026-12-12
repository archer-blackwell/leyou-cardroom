import type {IncomingMessage,ServerResponse} from 'node:http';
import {createHash} from 'node:crypto';
import jpeg from 'jpeg-js';
import type {PGlite} from '@electric-sql/pglite';
import {playerIdentity} from './player-session.ts';

export async function avatarRequest(db:PGlite,req:IncomingMessage,res:ServerResponse){
  if(req.method==='GET'){
    const hash=/^\/avatar\/([0-9a-f]{64})\.jpg$/.exec(req.url||'')?.[1];
    if(!hash)return false;
    const row=(await db.query<{jpeg:Uint8Array}>('SELECT jpeg FROM portraits WHERE hash=$1 LIMIT 1',[hash])).rows[0];
    if(!row){res.writeHead(404);res.end();return true;}
    res.setHeader('Content-Type','image/jpeg');res.setHeader('Cache-Control','public,max-age=86400');res.end(Buffer.from(row.jpeg));return true;
  }
  if(req.url!=='/avatar'||req.method!=='POST')return false;
  const token=/^Bearer ([a-f0-9-]{36})$/i.exec(req.headers.authorization||'')?.[1];
  if(!token)throw Error('请重新登录');
  const actor=await playerIdentity(db,token);
  if(!(await db.query('SELECT id FROM accounts WHERE id=$1 AND NOT banned',[actor])).rows.length)throw Error('请重新登录');
  let size=0;const parts:Buffer[]=[];
  for await(const chunk of req){size+=chunk.length;if(size>1024*1024)throw Error('图片过大，请重新裁剪');parts.push(chunk);}
  let image;
  try{image=jpeg.decode(Buffer.concat(parts),{maxResolutionInMP:4,maxMemoryUsageInMB:64,useTArray:true});}catch{throw Error('请选择清晰的正方形照片');}
  if(image.width!==image.height||image.width<32)throw Error('请将头像裁剪为正方形');
  const side=144,data=Buffer.alloc(side*side*4);
  for(let y=0;y<side;y++)for(let x=0;x<side;x++){const src=4*(Math.floor(y*image.height/side)*image.width+Math.floor(x*image.width/side));data.set(image.data.subarray(src,src+4),(y*side+x)*4);}
  const bytes=Buffer.from(jpeg.encode({width:side,height:side,data},82).data);
  const hash=createHash('sha256').update(bytes).digest('hex');
  await db.query('INSERT INTO portraits(actor,hash,jpeg) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[actor,hash,bytes]);
  res.end(JSON.stringify({avatar:'/avatar/'+hash+'.jpg'}));return true;
}
