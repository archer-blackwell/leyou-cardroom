import {mkdir,readFile,realpath,stat} from 'node:fs/promises';
import {basename,join,relative,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {createServer} from 'node:net';

export async function localDbPath(){
  if(process.env.LEYOU_LOCAL_DB)return resolve(process.env.LEYOU_LOCAL_DB);
  const base=await realpath('.local');let selected:string;
  try{selected=(await readFile(join(base,'active-db'),'utf8')).trim();}
  catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return join(base,'cardroom');throw e;}
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(selected))throw Error('本地资料库选择无效');
  const path=await realpath(join(base,selected));
  if(relative(base,path)!==basename(path)||!(await stat(join(path,'PG_VERSION'))).isFile())throw Error('本地资料库必须是 .local 内现存的资料库副本');
  return path;
}

// One writer or cold-copy reader at a time, even across different HTTP ports.
export async function lockStore(path:string){
  const canonical=await realpath(path);
  const key=createHash('sha256').update(process.platform==='win32'?canonical.toLowerCase():canonical).digest('hex').slice(0,36);
  const address=process.platform==='win32'?'\\\\.\\pipe\\leyou-store-'+key:
    process.platform==='linux'?'\0leyou-store-'+key:join(tmpdir(),'leyou-store-'+key+'.sock');
  const lock=createServer(socket=>socket.destroy());
  await new Promise<void>((ok,fail)=>{
    const error=(e:NodeJS.ErrnoException)=>fail(e.code==='EADDRINUSE'?Error('该资料库正在使用，请先安全停机'):e);
    lock.once('error',error);lock.listen(address,()=>{lock.off('error',error);ok();});
  });
  return ()=>new Promise<void>((ok,fail)=>lock.close(e=>e?fail(e):ok()));
}
export async function openStorePath(){
  await mkdir('.local',{recursive:true});const path=await localDbPath();await mkdir(path,{recursive:true});
  return {path,unlock:await lockStore(path)};
}
