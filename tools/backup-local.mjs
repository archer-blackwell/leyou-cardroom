import {mkdir,readFile,writeFile,copyFile,readdir,rename} from 'node:fs/promises';
import {constants,createReadStream} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {join,basename} from 'node:path';
import {localDbPath,lockStore} from '../server/local-store.ts';
const db=await localDbPath(),unlock=await lockStore(db);
async function hash(file){const h=createHash('sha256');for await(const chunk of createReadStream(file))h.update(chunk);return h.digest('hex');}
try{
  const control=await readFile(join(db,'global','pg_control'));
  if((await readFile(join(db,'PG_VERSION'),'utf8')).trim()!=='19'||control.readUInt32LE(16)!==1)throw Error('资料库尚无正常关闭检查点，请先安全停机');
  const base=join('.local','backups');await mkdir(base,{recursive:true});
  const name=basename(db)+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,6);
  const temp=join(base,name+'.partial'),target=join(base,name);await mkdir(temp);
  const manifest=[];
  async function copy(relative){
    const dir=join(db,relative);
    for(const ent of await readdir(dir,{withFileTypes:true})){
      const part=join(relative,ent.name),from=join(db,part),to=join(temp,'data',part);
      if(ent.isDirectory()){await mkdir(to);await copy(part);}
      else if(ent.isFile()){
        await copyFile(from,to,constants.COPYFILE_EXCL);
        const digest=await hash(to);if(digest!==await hash(from))throw Error('冷备校验失败');
        manifest.push(digest+'  '+part);
      }else throw Error('不支持的资料库文件类型');
    }
  }
  await mkdir(join(temp,'data'));await copy('');
  await writeFile(join(temp,'SHA256SUMS'),manifest.join('\n')+'\n');await rename(temp,target);
  console.log(target+' · 已校验 '+manifest.length+' 个文件');
}finally{await unlock();}
