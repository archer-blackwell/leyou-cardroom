import {randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {centralIdentity} from './admin-central.ts';
import jpeg from 'jpeg-js';
import type {PGlite,Transaction} from '@electric-sql/pglite';
import {AdminError,permissions,type Staff,type Role} from './admin-service.ts';
import {checkSession,hash,once,permit,textField,writeAudit} from './admin-security.ts';

const derive=promisify(scrypt);
const roles:Role[]=['super','operations','service','finance'];
type Login=Staff&{username:string;avatar:string;maxDevices:number};
export async function encode(password:string){
  const salt=randomBytes(16).toString('hex');
  return salt+':'+(await derive(password,salt,32) as Buffer).toString('hex');
}
export function isPasswordHash(value:unknown):value is string{
  return typeof value==='string'&&/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(value);
}
class WrongPassword extends Error {
  scope:string;
  login:boolean;
  constructor(scope:string,login:boolean){super('验证失败');this.scope=scope;this.login=login;}
}

// A failed secondary check can follow a quota reservation. Roll back all business
// writes first, then commit the failed attempt alone, including on process restart.
export async function staffTransaction<T>(db:PGlite,work:(tx:Transaction)=>Promise<T>):Promise<T>{
  const result=await db.transaction(async tx=>{
    await tx.exec('SAVEPOINT staff_action');
    try{return {value:await work(tx)};}
    catch(e){
      if(!(e instanceof WrongPassword))throw e;
      await tx.exec('ROLLBACK TO SAVEPOINT staff_action');
      await tx.query('DELETE FROM admin_attempts WHERE expires<=now()');
      await tx.query(`INSERT INTO admin_attempts(scope,failures,expires) VALUES($1,1,now()+interval '5 minutes')
        ON CONFLICT(scope) DO UPDATE SET failures=admin_attempts.failures+1`,[e.scope]);
      return {error:e.login?new AdminError(401,'账号或密码不正确'):new AdminError(403,'本人登录密码不正确')};
    }
  });
  if(result.error)throw result.error;
  return result.value as T;
}
async function verify(tx:Transaction,raw:unknown,secret:string|undefined,key:string){
  const scope=hash(key);
  const {rows:[old]}=await tx.query<{failures:number}>('SELECT failures FROM admin_attempts WHERE scope=$1 AND expires>now() FOR UPDATE',[scope]);
  if(old&&old.failures>=8)throw new AdminError(429,'尝试次数过多，请稍后再试');
  const valid=isPasswordHash(secret);
  const [salt,digest]=(valid?secret:'0'.repeat(32)+':'+'0'.repeat(64)).split(':');
  const pw=typeof raw==='string'&&raw.length<=256?raw:'';
  const check=await derive(pw,salt,32) as Buffer;
  if(!timingSafeEqual(check,Buffer.from(digest,'hex'))||!valid||!pw)throw new WrongPassword(scope,key.startsWith('login:'));
  if(old)await tx.query('DELETE FROM admin_attempts WHERE scope=$1',[scope]);
}
type InitialStaff={id:string;role:Role}&({key:string}|{secret:string});
export async function seedStaff(db:PGlite,users:InitialStaff[]){
  await db.transaction(async tx=>{
    for(const u of users){
      const secret='secret' in u?u.secret:await encode(u.key);
      if(!isPasswordHash(secret))throw Error('运营账号密码格式无效');
      await tx.query('INSERT INTO admin_staff(id,username,role,secret) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[u.id,u.role==='super'?'admin':u.role,u.role,secret]);
    }
  });
}
export async function verifyStaffPassword(tx:Transaction,staff:Staff,password:unknown){
  if(staff.centralAuth){
    if(typeof password!=='string'||!password)throw new AdminError(403,'请输入本人登录密码');
    await centralIdentity(staff.centralAuth,password);return;
  }
  const {rows:[u]}=await tx.query<{secret:string}>('SELECT secret FROM admin_staff WHERE id=$1 FOR UPDATE',[staff.id]);
  await verify(tx,password,u?.secret,'verify:'+staff.id);
}
async function kickExcess(tx:Transaction){
  await tx.query(`UPDATE admin_sessions SET state='kicked' WHERE id IN (SELECT id FROM
    (SELECT id,row_number() OVER(PARTITION BY staff ORDER BY id DESC) position FROM admin_sessions WHERE state='active' AND expires>now()) ranked
    WHERE position>(SELECT cap FROM admin_devices WHERE id=1))`);
}
export function publicStaff(s:Login){return {id:s.id,username:s.username,role:s.role,avatar:s.avatar,maxDevices:s.maxDevices,grants:s.grants};}
export async function sessionStaff(db:PGlite,header:string|undefined):Promise<Login>{
  const token=header?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if(!token)throw new AdminError(401,'请先登录运营台');
  const session=hash(token);
  const {rows:[s]}=await db.query<Login&{state:string;valid:boolean}>(`SELECT u.id,u.role,u.username,u.avatar,s.state,s.expires>now() valid,
    (SELECT cap FROM admin_devices WHERE id=1) "maxDevices",r.grants FROM admin_sessions s JOIN admin_staff u ON u.id=s.staff
    LEFT JOIN admin_roles r ON r.role=u.role WHERE s.digest=$1`,[session]);
  if(!s?.valid||s.state!=='active')throw new AdminError(401,s?.state==='kicked'?'账号已在其他设备登录':'登录已结束，请重新登录');
  return {...s,session,grants:permissions(s.role).filter(g=>!s.grants||s.grants.includes(g))};
}
export async function signIn(db:PGlite,input:Record<string,unknown>,ip:string){
  const username=textField(input.username,80),device=hash(textField(input.device,200)),token=randomBytes(32).toString('hex');
  await staffTransaction(db,async tx=>{
    const {rows:[u]}=await tx.query<{id:string;secret:string}>('SELECT id,secret FROM admin_staff WHERE username=$1 FOR UPDATE',[username]);
    await verify(tx,input.password,u?.secret,'login:'+ip);
    await tx.query("UPDATE admin_sessions SET state='kicked' WHERE staff=$1 AND device=$2 AND state='active'",[u.id,device]);
    await tx.query('INSERT INTO admin_sessions(staff,device,digest) VALUES($1,$2,$3)',[u.id,device,hash(token)]);
    await kickExcess(tx);
  });
  return {...publicStaff(await sessionStaff(db,'Bearer '+token)),token};
}
export async function signOut(db:PGlite,s:Staff){
  await db.query("UPDATE admin_sessions SET state='logout' WHERE digest=$1 AND staff=$2",[s.session,s.id]);return {ok:true};
}
export async function roleMatrix(db:PGlite,staff:Staff){
  permit(staff,'roles');
  return db.transaction(async tx=>{
    await checkSession(tx,staff,'roles');
    const {rows}=await tx.query<{role:Role;grants:string[]}>('SELECT role,grants FROM admin_roles');
    return roles.map(role=>({role,allowed:permissions(role),effective:rows.find(r=>r.role===role)?.grants??permissions(role)}));
  });
}
function portrait(data:unknown){
  if(typeof data!=='string'||data.length>1048576||!/^data:image\/jpeg;base64,/.test(data))throw new AdminError(400,'请选择正方形照片');
  try{
    const p=jpeg.decode(Buffer.from(data.slice(23),'base64'),{maxMemoryUsageInMB:32,maxResolutionInMP:1});
    if(p.width!==p.height||p.width>512||p.width<32)throw Error();
    return 'data:image/jpeg;base64,'+Buffer.from(jpeg.encode(p,82).data).toString('base64');
  }catch{throw new AdminError(400,'请将头像裁剪为 32 至 512 像素的正方形');}
}
export async function accountAction(db:PGlite,staff:Staff,input:Record<string,unknown>){
  const action=String(input.action),personal=['avatar','password'].includes(action);
  if(!personal)permit(staff,action);
  return staffTransaction(db,async tx=>{
    await checkSession(tx,staff,personal?undefined:action);
    return once(tx,staff,input,async()=>{
      let verification='登录会话';
      if(action==='password'){
        await verifyStaffPassword(tx,staff,input.currentPassword);
        if(typeof input.newPassword!=='string'||input.newPassword.length<10||input.newPassword.length>128||input.newPassword===input.currentPassword)throw new AdminError(400,'新密码须为 10 至 128 位，且与旧密码不同');
        await tx.query('UPDATE admin_staff SET secret=$2 WHERE id=$1',[staff.id,await encode(input.newPassword)]);
        await tx.query("UPDATE admin_sessions SET state='logout' WHERE staff=$1 AND digest<>$2 AND state='active'",[staff.id,staff.session]);
        verification='密码';
      }else if(action==='avatar'){
        await tx.query('UPDATE admin_staff SET avatar=$2 WHERE id=$1',[staff.id,portrait(input.dataUrl)]);
      }else if(action==='maxDevices'){
        textField(input.reason);
        if(typeof input.limit!=='number'||!Number.isInteger(input.limit)||input.limit<1||input.limit>10)throw new AdminError(400,'设备上限须为 1 至 10');
        await tx.query('UPDATE admin_devices SET cap=$1 WHERE id=1',[input.limit]);await kickExcess(tx);
      }else if(action==='roleGrants'){
        textField(input.reason);
        await verifyStaffPassword(tx,staff,input.password);verification='密码';
        const role=input.role as Role,grants=input.grants;
        if(role==='super'||!roles.includes(role)||!Array.isArray(grants)||grants.some(x=>!permissions(role).includes(x)))throw new AdminError(400,'岗位权限超出允许范围');
        await tx.query('INSERT INTO admin_roles VALUES($1,$2) ON CONFLICT(role) DO UPDATE SET grants=excluded.grants',[role,JSON.stringify([...new Set(grants)])]);
      }else throw new AdminError(400,'操作类型无效');
      await writeAudit(tx,staff,input,{verification});return {ok:true};
    },async()=>{
      if(action!=='password')return;
      const {rows:[account]}=await tx.query<{secret:string}>('SELECT secret FROM admin_staff WHERE id=$1',[staff.id]);
      const [salt,digest]=account.secret.split(':');
      if(typeof input.newPassword!=='string'||input.newPassword.length>128||!timingSafeEqual(await derive(input.newPassword,salt,32) as Buffer,Buffer.from(digest,'hex')))
        throw new AdminError(409,'操作编号已用于其他改密请求');
    });
  });
}
