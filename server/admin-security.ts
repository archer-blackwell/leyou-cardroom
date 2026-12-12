import {createHash} from 'node:crypto';
import {verifyCentralAction} from './admin-central.ts';
import type {Transaction} from '@electric-sql/pglite';
import {AdminError,permissions,type Staff} from './admin-service.ts';

export const securityGrants={
  super:['tickets','reviewGrant','directGrant','roles','roleGrants','maxDevices','fund','fundInject'],
  operations:['tickets','applyGrant'],service:[],finance:[]
};
export const securitySchema=`
  CREATE TABLE IF NOT EXISTS admin_staff(id text PRIMARY KEY,username text UNIQUE NOT NULL,role text NOT NULL,
    secret text NOT NULL,avatar text NOT NULL DEFAULT '',quota int NOT NULL DEFAULT 100000 CHECK(quota>=0));
  CREATE TABLE IF NOT EXISTS admin_attempts(
    scope text PRIMARY KEY, failures int NOT NULL CHECK(failures>0), expires timestamptz NOT NULL);
  CREATE TABLE IF NOT EXISTS admin_sessions(id bigserial PRIMARY KEY,digest text UNIQUE NOT NULL,staff text NOT NULL REFERENCES admin_staff,
    device text NOT NULL,state text NOT NULL DEFAULT 'active',expires timestamptz NOT NULL DEFAULT now()+interval '12 hours');
  CREATE INDEX IF NOT EXISTS staff_sessions ON admin_sessions(staff,state,id);
  CREATE TABLE IF NOT EXISTS admin_devices(id int PRIMARY KEY,cap int NOT NULL CHECK(cap BETWEEN 1 AND 10));
  INSERT INTO admin_devices VALUES(1,1) ON CONFLICT DO NOTHING;
  CREATE TABLE IF NOT EXISTS admin_roles(role text PRIMARY KEY,grants jsonb NOT NULL);
  CREATE TABLE IF NOT EXISTS grant_tickets(id uuid PRIMARY KEY,actor text NOT NULL REFERENCES accounts,uid text NOT NULL,
    amount int NOT NULL CHECK(amount>0),reason text NOT NULL,note text NOT NULL,applicant text NOT NULL REFERENCES admin_staff,
    status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),reviewer text REFERENCES admin_staff,
    rejection text,created timestamptz NOT NULL DEFAULT now(),reviewed timestamptz);
  CREATE INDEX IF NOT EXISTS grant_tickets_staff ON grant_tickets(applicant,created DESC);
  CREATE TABLE IF NOT EXISTS admin_receipts(actor text,request text,fingerprint text NOT NULL,result jsonb NOT NULL,PRIMARY KEY(actor,request));
  ALTER TABLE admin_audit ADD COLUMN IF NOT EXISTS role text;
  ALTER TABLE admin_audit ADD COLUMN IF NOT EXISTS ip text;
  ALTER TABLE admin_audit ADD COLUMN IF NOT EXISTS verification text;
  ALTER TABLE admin_audit ADD COLUMN IF NOT EXISTS target_uid text;
  ALTER TABLE admin_audit ADD COLUMN IF NOT EXISTS amount int;
  ALTER TABLE admin_audit ADD COLUMN IF NOT EXISTS reason text;
  CREATE OR REPLACE FUNCTION prevent_admin_audit_change() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'Audit records are append-only'; END; $$;
  DROP TRIGGER IF EXISTS immutable_audit ON admin_audit;
  CREATE TRIGGER immutable_audit BEFORE UPDATE OR DELETE OR TRUNCATE ON admin_audit FOR EACH STATEMENT EXECUTE FUNCTION prevent_admin_audit_change();
`;
export function hash(s:string){return createHash('sha256').update(s).digest('hex');}
export function textField(v:unknown,n=200){
  if(typeof v!=='string'||!v.trim()||v.length>n)throw new AdminError(400,'请检查填写内容');
  return v.trim();
}
export function permit(staff:Staff,action:string){
  if(!permissions(staff.role).includes(action)||staff.grants&&!staff.grants.includes(action))throw new AdminError(403,'当前岗位无权使用此功能');
}
export async function checkSession(tx:Transaction,staff:Staff,action?:string){
  if(staff.centralAuth)return verifyCentralAction(tx,staff,action);
  if(!staff.session)return; // Server-side callers are already authenticated by their entry point.
  const {rows:[s]}=await tx.query<{state:string;valid:boolean;grants:string[]|null}>(`SELECT s.state,s.expires>now() valid,r.grants FROM admin_sessions s
    JOIN admin_staff u ON u.id=s.staff LEFT JOIN admin_roles r ON r.role=u.role WHERE s.digest=$1 AND u.id=$2 AND u.role=$3 FOR UPDATE OF s`,[staff.session,staff.id,staff.role]);
  if(!s?.valid||s.state!=='active')throw new AdminError(401,s?.state==='kicked'?'账号已在其他设备登录':'请重新登录');
  if(action)permit({...staff,grants:s.grants??undefined},action);
}
export async function writeAudit(tx:Transaction,staff:Staff,input:Record<string,unknown>,meta:{uid?:string;amount?:number;reason?:string;verification?:string}={}){
  const {password,currentPassword,newPassword,dataUrl,cover,...safe}=input;
  await tx.query('INSERT INTO admin_audit(actor,request,operation,role,ip,verification,target_uid,amount,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [staff.id,input.key,JSON.stringify({...safe,verification:meta.verification??'登录会话'}),staff.role,staff.ip??null,meta.verification??'登录会话',meta.uid??input.uid??null,meta.amount??null,meta.reason??input.reason??null]);
}
export async function once(tx:Transaction,staff:Staff,input:Record<string,unknown>,work:()=>Promise<Record<string,unknown>>,onReplay?:()=>Promise<void>){
  const key=textField(input.key,80);
  const {password,currentPassword,newPassword,dataUrl,...rest}=input;
  const safe={...rest,...(typeof dataUrl==='string'?{image:hash(dataUrl)}:{})};
  const fingerprint=hash(JSON.stringify(Object.entries(safe).sort(([a],[b])=>a.localeCompare(b))));
  const {rows:[old]}=await tx.query<{fingerprint:string;result:Record<string,unknown>}>('SELECT fingerprint,result FROM admin_receipts WHERE actor=$1 AND request=$2',[staff.id,key]);
  if(old){if(old.fingerprint!==fingerprint)throw new AdminError(409,'操作编号已用于其他请求');if(onReplay)await onReplay();return old.result;}
  if((await tx.query('SELECT 1 FROM admin_audit WHERE actor=$1 AND request=$2',[staff.id,key])).rows.length)throw new AdminError(409,'操作编号已用于其他请求');
  const result=await work();
  await tx.query('INSERT INTO admin_receipts VALUES($1,$2,$3,$4)',[staff.id,key,fingerprint,JSON.stringify(result)]);
  return result;
}
