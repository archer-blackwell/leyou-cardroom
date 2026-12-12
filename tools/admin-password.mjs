import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
import {randomUUID} from 'node:crypto';
import {database} from '../server/room.ts';
import {openStorePath} from '../server/local-store.ts';
import {localStaff} from '../server/admin-http.ts';
import {encode} from '../server/admin-auth.ts';
import {hash,writeAudit} from '../server/admin-security.ts';

async function readPassword(){
  if(!process.stdin.isTTY)throw Error('请在交互式终端中设置密码');
  const silent=new Writable({write(_chunk,_encoding,done){done();}});
  const reader=createInterface({input:process.stdin,output:silent,terminal:true,historySize:0});
  const abort=new AbortController();
  reader.once('SIGINT',()=>abort.abort());
  reader.once('close',()=>abort.abort());
  try{
    process.stdout.write('输入 10 至 128 位新密码（输入时隐藏） ');
    const password=await reader.question('',{signal:abort.signal});
    if(password.length<10||password.length>128||!password.trim())throw Error('密码长度或内容无效');
    process.stdout.write('\n再次输入新密码 ');
    if(password!==await reader.question('',{signal:abort.signal}))throw Error('两次输入的密码不一致');
    return password;
  }finally{
    reader.close();
    process.stdout.write('\n');
  }
}

async function changePassword(){
  const username=process.argv[2];
  if(process.env.OPS_CENTRAL||process.env.NODE_ENV==='production')throw Error('此命令仅供本地独立沙箱使用');
  if(!['admin','operations','service','finance'].includes(username)||process.argv.length!==3){
    throw Error('请指定一个本地账号 admin、operations、service 或 finance');
  }
  const store=await openStorePath();
  try{
    console.log('本地资料库',store.path,'\n设置账号',username,'的密码，保存后该账号需重新登录。');
    const password=await readPassword();
    const secret=await encode(password);
    const db=await database(store.path);
    try{
      await localStaff(db);
      await db.transaction(async tx=>{
        const {rows:[staff]}=await tx.query("UPDATE admin_staff SET secret=$1 WHERE username=$2 AND id='local-'||role RETURNING id,role",[secret,username]);
        if(!staff)throw Error('没有找到本机初始化的岗位账号');
        await tx.query("UPDATE admin_sessions SET state='logout' WHERE staff=$1 AND state='active'",[staff.id]);
        await tx.query("DELETE FROM admin_attempts WHERE scope=$1",[hash('verify:'+staff.id)]);
        await writeAudit(tx,staff,{action:'password',key:randomUUID()},{verification:'本机离线设置'});
      });
    }finally{await db.close();}
  }finally{await store.unlock();}
  console.log('本地密码已设置，可启动运营后台登录。');
}

changePassword().catch(error=>{
  console.error(error.name==='AbortError'?'已取消':error.message);
  process.exitCode=1;
});
