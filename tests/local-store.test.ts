import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {once} from 'node:events';
import {promisify} from 'node:util';
import {mkdtemp,readFile,readdir,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
const cli=promisify(execFile);
const file=(name:string)=>fileURLToPath(new URL('../'+name,import.meta.url));

test('资料库阻止重复进程，安全停机并能从经校验的冷备恢复',async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'leyou-store-')),env={...process.env,LEYOU_LOCAL_PORT:'0',LEYOU_LOCAL_DB:''};
  t.after(()=>rm(cwd,{force:true,recursive:true}));
  const cmd=(name:string,args:string[]=[],override:Record<string,string>={})=>cli(process.execPath,[file(name),...args],{cwd,env:{...env,...override},windowsHide:true});
  async function start(db=''){
    const child=spawn(process.execPath,[file('server/local.ts')],{cwd,env:{...env,LEYOU_LOCAL_DB:db},windowsHide:true,stdio:['ignore','pipe','pipe']});
    const exited=once(child,'exit');let logs='';
    const port=await new Promise<string>((ok,fail)=>{
      child.on('error',fail);child.stderr.on('data',s=>logs+=s);
      child.stdout.on('data',s=>{const p=String(s).match(/127\.0\.0\.1:(\d+)/);if(p)ok(p[1]);});
      child.once('exit',code=>fail(Error('服务退出 '+code+' '+logs.slice(-200))));
    });
    const url='http://127.0.0.1:'+port;
    const finish=async()=>{await cmd('tools/stop-local.mjs',[port]);assert.equal((await exited)[0],0);};
    return {url,finish};
  }
  const one=await start();
  const health=await fetch(one.url+'/health');
  assert.equal(health.status,200);
  assert.deepEqual(await health.json(),{alive:true,ready:true});
  const login=await fetch(one.url+'/login',{method:'POST'});assert.equal(login.status,200);const {token}=await login.json() as {token:string};
  await assert.rejects(cmd('server/local.ts'),/正在使用/);
  await assert.rejects(cmd('tools/backup-local.mjs'),/正在使用/);
  const rejected=await fetch(one.url+'/local-stop',{method:'POST'});assert.equal(rejected.status,403);
  await one.finish();await cmd('tools/backup-local.mjs');
  const backups=join(cwd,'.local','backups'),[name]=await readdir(backups);
  assert.ok((await readFile(join(backups,name,'SHA256SUMS'),'utf8')).includes('PG_VERSION'));
  const two=await start(join(backups,name,'data'));
  const state=await fetch(two.url+'/state',{headers:{Authorization:'Bearer '+token}});assert.equal(state.status,200);assert.equal((await state.json() as {coins:number}).coins,10);
  await two.finish();
  await writeFile(join(cwd,'.local','active-db'),'../escape');
  await assert.rejects(cmd('server/local.ts'),/选择无效/);
});