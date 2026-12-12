import {createHash} from 'node:crypto';
import type {Transaction} from '@electric-sql/pglite';

export const profileSchema=`
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS nickname text;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS needs_region boolean NOT NULL DEFAULT false;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS gender text NOT NULL DEFAULT '保密';
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS region text;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS avatar text NOT NULL DEFAULT 'guest0';
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS phone text;
CREATE UNIQUE INDEX IF NOT EXISTS account_nickname ON accounts(lower(nickname)) WHERE nickname IS NOT NULL;
CREATE TABLE IF NOT EXISTS portraits(actor text REFERENCES accounts(id), hash text, jpeg bytea NOT NULL, PRIMARY KEY(actor,hash));`;
export type ProfileEdit={kind:'profile';name:string;region:string;gender:string;avatar:string;phone?:string};
type Member={id:string;nickname?:string;ageprofile?:string;region?:string;gender?:string;avatar?:string;phone?:string};
export const publicNumber=(id:string)=>createHash('sha256').update('tea-public:'+id).digest('hex').slice(0,9).toUpperCase();
export function publicProfile(u:Member){
  const number=publicNumber(u.id);
  return {number,name:u.nickname||'茶友'+number,gender:u.gender||'保密',avatar:u.avatar||'guest0',region:u.region||'',configured:!!u.region,verified:u.ageprofile!=='unverified'};
}
export async function saveProfile(tx:Transaction,id:string,c:ProfileEdit){
  if(typeof c.name!=='string')throw Error('请填写昵称');
  const name=c.name.normalize('NFKC').trim();
  if(!/^[\p{L}\p{N}·_]{2,14}$/u.test(name)||/^茶友[0-9a-f]{9}$/i.test(name)&&name!=='茶友'+publicNumber(id))throw Error('昵称请使用二至十四个汉字、字母或数字');
  if(!['男','女','保密'].includes(c.gender)||!['山东','四川','湖南','广东','全国'].includes(c.region))throw Error('请选择性别和地区');
  if(typeof c.avatar!=='string')throw Error('请选择头像');
  if(!/^guest[0-5]$/.test(c.avatar)){
    const match=/^\/avatar\/([0-9a-f]{64})\.jpg$/.exec(c.avatar);
    if(!match||!(await tx.query('SELECT 1 FROM portraits WHERE actor=$1 AND hash=$2',[id,match[1]])).rows.length)throw Error('请重新选取头像');
  }
  if(c.phone!==undefined&&!/^\+?[0-9]{7,15}$/.test(c.phone))throw Error('手机号格式不正确');
  try{
    await tx.query('UPDATE accounts SET nickname=$2,region=$3,gender=$4,avatar=$5,phone=coalesce($6,phone) WHERE id=$1',[id,name,c.region,c.gender,c.avatar,c.phone??null]);
  }catch(e){if((e as {code?:string}).code==='23505')throw Error('昵称已有人使用，换一个试试');throw e;}
}
