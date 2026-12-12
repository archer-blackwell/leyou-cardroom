import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {database} from '../server/room.ts';
import {isPasswordHash,seedStaff,signIn,accountAction,sessionStaff} from '../server/admin-auth.ts';
import {localAccounts} from '../server/local-accounts.ts';

const key=()=>randomBytes(32).toString('hex');
const legacy=()=>({salt:key(),users:['super','operations','service','finance'].map(role=>({id:'local-'+role,role,key:key()}))});

test('首次创建与旧文件迁移只落盘凭据摘要，损坏时保留原件',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'leyou-bootstrap-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'admin-accounts.json');
  const [first,other]=await Promise.all([localAccounts(file),localAccounts(file)]);
  assert.deepEqual(first,other);
  assert.equal(first.users.length,4);
  assert.ok(first.users.every(user=>isPasswordHash(user.secret)&&!('key' in user)));
  const broken=legacy();
  broken.users[2].key='';
  await writeFile(file,JSON.stringify(broken));
  await assert.rejects(localAccounts(file),/账号文件无效/);
  assert.equal(await readFile(file,'utf8'),JSON.stringify(broken));
});

test('旧四岗位可登录，改密和错误锁定跨重启保留，过期后恢复',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'leyou-restart-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'admin-accounts.json'),store=join(dir,'db');
  const original=legacy();
  await writeFile(file,JSON.stringify(original));
  const boot=await localAccounts(file);
  const saved=await readFile(file,'utf8');
  assert.equal(boot.salt,original.salt);
  assert.ok(original.users.every(u=>!saved.includes(u.key)));
  assert.ok(!saved.includes('"key"'));
  let db=await database(store);
  const ip='127.0.0.1';
  const login=(username:string,password:string)=>signIn(db,{username,password,device:'check'},ip);
  const next=key();
  try{
    await seedStaff(db,boot.users);
    for(const {role,key:password} of original.users){
      const staff=await login(role==='super'?'admin':role,password);
      assert.equal(staff.role,role);
      if(role==='super'){
        const session=await sessionStaff(db,'Bearer '+staff.token);
        await accountAction(db,session,{action:'password',key:randomUUID(),currentPassword:password,newPassword:next});
      }
    }
    for(let i=0;i<8;i++)await assert.rejects(login('admin',original.users[0].key),{status:401});
  }finally{await db.close();}
  db=await database(store);
  try{
    await seedStaff(db,(await localAccounts(file)).users);
    assert.equal(await readFile(file,'utf8'),saved);
    await assert.rejects(login('admin',next),{status:429});
    await db.query("UPDATE admin_attempts SET expires=now()-interval '1 second'");
    await assert.rejects(login('admin',boot.users[0].secret),{status:401});
    assert.equal((await login('admin',next)).role,'super');
    assert.equal((await db.query('SELECT 1 FROM admin_attempts')).rows.length,0);
  }finally{await db.close();}
});
