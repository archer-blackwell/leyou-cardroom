import type {PGlite,Transaction} from '@electric-sql/pglite';
import {AdminError,permissions,type Staff,type Role} from './admin-service.ts';
export async function centralIdentity(auth:string|undefined,password?:unknown) {
  if(!auth)throw new AdminError(401,'请先登录运营台');
  const res=await fetch('http://127.0.0.1:'+Number(process.env.OPS_PORT||14179)+'/internal/leyou',{
    method:password===undefined?'GET':'POST',headers:{Authorization:auth,'Content-Type':'application/json'},
    body:password===undefined?undefined:JSON.stringify({password}),signal:AbortSignal.timeout(4000)
  });
  if(!res.ok)throw new AdminError(res.status,'运营身份或权限校验失败');
  return await res.json() as {id:string;username:string;role:Role;maxDevices:number};
}
export async function centralStaff(db:PGlite,auth:string|undefined) {
  const identity=await centralIdentity(auth);
  const id='ops-'+identity.id;
  const {rows:[row]}=await db.query<{avatar:string}>(`INSERT INTO admin_staff(id,username,role,secret)
    VALUES($1,$2,$3,'external') ON CONFLICT(id) DO UPDATE SET role=excluded.role
    RETURNING avatar`,[id,id,identity.role]);
  const grants=await roleGrants(db,identity.role);
  return {...identity,id,avatar:row.avatar,grants,centralAuth:auth};
}
async function roleGrants(db:Transaction|PGlite,role:Role){
  const rows=(await db.query<{grants:string[]}>('SELECT grants FROM admin_roles WHERE role=$1',[role])).rows;
  return permissions(role).filter(g=>!rows.length||rows[0].grants.includes(g));
}
export async function verifyCentralAction(db:Transaction,staff:Staff,action?:string){
  const identity=await centralIdentity(staff.centralAuth);
  if(staff.id!=='ops-'+identity.id||staff.role!==identity.role)throw new AdminError(403,'岗位授权已变更');
  if(action&&!(await roleGrants(db,identity.role)).includes(action))throw new AdminError(403,'当前岗位无权使用此功能');
}
