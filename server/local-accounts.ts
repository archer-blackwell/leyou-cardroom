import {randomBytes,randomUUID} from 'node:crypto';
import {link,readFile,rename,unlink,writeFile} from 'node:fs/promises';
import {encode,isPasswordHash} from './admin-auth.ts';
import type {Role} from './admin-service.ts';

const roles:Role[]=['super','operations','service','finance'];
type LocalUser={id:string;role:Role;secret:string};
type Accounts={salt:string;users:LocalUser[]};

async function save(path:string,data:Accounts,create:boolean){
  const tmp=path+'.'+randomUUID()+'.tmp';
  await writeFile(tmp,JSON.stringify(data,null,2),{flag:'wx',mode:0o600});
  try{
    // Publish a complete file without replacing another first-start winner.
    if(create)await link(tmp,path);
    else await rename(tmp,path);
  }finally{
    await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});
  }
}

export async function localAccounts(path='.local/admin-accounts.json'):Promise<Accounts>{
  let raw:string;
  try{raw=await readFile(path,'utf8');}
  catch(e){
    if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;
    const users=await Promise.all(roles.map(async role=>({
      id:'local-'+role,role,secret:await encode(randomBytes(32).toString('hex'))
    })));
    try{await save(path,{salt:randomBytes(32).toString('hex'),users},true);}
    catch(err){if((err as NodeJS.ErrnoException).code!=='EEXIST')throw err;}
    raw=await readFile(path,'utf8');
  }

  const invalid=()=>new Error('本地运营账号文件无效，请核对备份');
  let file:{salt:string;users:(LocalUser&{key?:string})[]};
  try{file=JSON.parse(raw);}catch{throw invalid();}
  if(typeof file?.salt!=='string'||file.salt.length!==64||!Array.isArray(file.users)||!file.users.length)throw invalid();
  const users:LocalUser[]=[];
  let migrate=false;
  for(const user of file.users){
    if(!roles.includes(user?.role)||typeof user.id!=='string'||!user.id)throw invalid();
    const {id,role,key,secret}=user;
    if(key!==undefined){
      if(typeof key!=='string'||key.length!==64||secret!==undefined)throw invalid();
      users.push({id,role,secret:await encode(key)});
      migrate=true;
    }else{
      if(!isPasswordHash(secret))throw invalid();
      users.push({id,role,secret});
    }
  }
  const accounts={salt:file.salt,users};
  if(migrate)await save(path,accounts,false);
  return accounts;
}
