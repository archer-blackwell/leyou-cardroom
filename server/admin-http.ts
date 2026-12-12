import type {IncomingMessage,ServerResponse} from 'node:http';
import {centralStaff} from './admin-central.ts';
import {createHmac,randomBytes} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import type {PGlite} from '@electric-sql/pglite';
import {adminRead,adminWrite,AdminError,type Role} from './admin-service.ts';
import {accountAction,publicStaff,roleMatrix,seedStaff,sessionStaff,signIn,signOut} from './admin-auth.ts';
import {grantAction,listTickets,readFund} from './admin-approval.ts';

export async function localStaff(db:PGlite){
  if(process.env.OPS_CENTRAL){
    const salt=randomBytes(32);
    return {user:(header:string|undefined)=>centralStaff(db,header),
      tag:(value:unknown)=>typeof value==='string'&&value.length<=200?createHmac('sha256',salt).update(value).digest('hex'):undefined};
  }
  const path='.local/admin-accounts.json';
  const roles:Role[]=['super','operations','service','finance'];
  const created={salt:randomBytes(32).toString('hex'),users:roles.map(role=>({id:'local-'+role,role,key:randomBytes(32).toString('hex')}))};
  try{await writeFile(path,JSON.stringify(created,null,2),{flag:'wx',mode:0o600});}
  catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}
  const file:typeof created=JSON.parse(await readFile(path,'utf8'));
  if(file.salt?.length!==64||!file.users?.length||file.users.some(x=>!roles.includes(x.role)||x.key?.length!==64||!x.id))throw Error('本地运营账号文件无效');
  await seedStaff(db,file.users);
  return {
    user(header:string|undefined){return sessionStaff(db,header);},
    tag(value:unknown){return typeof value==='string'&&value.length>0&&value.length<=200?createHmac('sha256',file.salt).update(value).digest('hex'):undefined;},
  };
}
const staticFiles=new Map([['/admin/material-samples.webp',['admin-material-samples.webp','image/webp']],['/admin/brand.webp',['admin-brand.webp','image/webp']],['/admin',['admin.html','text/html']],['/admin/',['admin.html','text/html']],['/admin/panel.css',['admin.css','text/css']],['/admin/panel.js',['admin-panel.js','text/javascript']],
  ...['ui','views','workspace','account','venue','materials'].map(n=>['/admin/'+n+'.js',['admin-'+n+'.js','text/javascript']] as [string,string[]])]);
async function inputBody(req:IncomingMessage,large=false){
  const parts:Buffer[]=[];let size=0;
  for await(const part of req){const b=Buffer.from(part);size+=b.length;if(size>(large?1100000:5000))throw new AdminError(413,'内容过长');parts.push(b);}
  let input:Record<string,unknown>;
  try{input=JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{throw new AdminError(400,'操作内容无效');}
  if(!input||typeof input!=='object'||Array.isArray(input))throw new AdminError(400,'操作内容无效');
  if(size>5000&&!['avatar','popup'].includes(String(input.action)))throw new AdminError(413,'内容过长');
  return input;
}
export async function serveAdmin(req:IncomingMessage,res:ServerResponse,db:PGlite,staff:Awaited<ReturnType<typeof localStaff>>){
  const url=new URL(req.url??'/','http://127.0.0.1:4178'),path=url.pathname;
  if(path!=='/admin'&&!path.startsWith('/admin/'))return false;
  try{
    if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)throw new AdminError(403,'请从本机运营台访问');
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','no-store');
    const file=staticFiles.get(path);
    if(file&&req.method==='GET'){
      res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");
      res.setHeader('Content-Type',file[1]+(file[1].startsWith('text/')?'; charset=utf-8':''));res.end(await readFile(new URL('./'+file[0],import.meta.url)));return true;
    }
    if(!path.startsWith('/admin/api/'))throw new AdminError(404,'页面不存在');
    res.setHeader('Content-Type','application/json; charset=utf-8');
    const name=path.slice('/admin/api/'.length),ip=req.socket.remoteAddress??'';
    if(name==='login'&&req.method==='POST'){if(process.env.OPS_CENTRAL)throw new AdminError(403,'请从统一运营台登录');res.end(JSON.stringify(await signIn(db,await inputBody(req),ip)));return true;}
    const user={...await staff.user(req.headers.authorization),ip};
    if(req.method==='POST'&&name==='logout'){res.end(JSON.stringify(await signOut(db,user)));return true;}
    if(req.method==='POST'&&name==='action'){
      const input=await inputBody(req,true),action=String(input.action);
      const run=['applyGrant','reviewGrant','directGrant','fundInject'].includes(action)?grantAction:
        ['avatar','password','maxDevices','roleGrants'].includes(action)?accountAction:adminWrite;
      res.end(JSON.stringify(await run(db,user,input)));return true;
    }
    if(req.method!=='GET')throw new AdminError(404,'页面不存在');
    if(name==='me'){res.end(JSON.stringify(publicStaff(user)));return true;}
    const data=name==='tickets'?await listTickets(db,user,url.searchParams):name==='roles'?await roleMatrix(db,user):
      name==='fund'?await readFund(db,user):await adminRead(db,user,name,url.searchParams);
    if(name==='export'&&data&&typeof data==='object'&&'csv' in data){
      res.setHeader('Content-Type','text/csv; charset=utf-8');res.setHeader('Content-Disposition','attachment; filename="leyou-report.csv"');
      res.end('\uFEFF'+data.csv);return true;
    }
    res.end(JSON.stringify(data));
  }catch(e){res.writeHead(e instanceof AdminError?e.status:500);res.end(JSON.stringify({error:e instanceof AdminError?e.message:'读取或保存失败，请重试'}));}
  return true;
}
