import {createHash,randomUUID} from 'node:crypto';
import type {PGlite,Transaction} from '@electric-sql/pglite';

const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
export const playerSessionSchema=`CREATE TABLE IF NOT EXISTS player_sessions(
  actor text PRIMARY KEY REFERENCES accounts, access_key text UNIQUE, device_key text NOT NULL UNIQUE);`;

// Older sandbox accounts used the bearer digest as their UID. Once upgraded only the active key is accepted.
export async function playerIdentity(db:PGlite,token:string){
  const key=digest(token);
  if(process.env.OPS_CENTRAL==='1'){
    const {rows}=await db.query<{id:string}>(`SELECT a.id FROM player_sessions s JOIN accounts a ON a.id=s.actor
      WHERE s.access_key=$1 AND NOT a.banned AND (left(a.id,3)='wx:' OR EXISTS(SELECT 1 FROM platform_links WHERE actor=a.id))`,[key]);
    if(!rows.length)throw Error('请重新登录');
    return rows[0].id;
  }
  const {rows}=await db.query<{id:string}>(`SELECT actor id FROM player_sessions WHERE access_key=$1
    UNION ALL SELECT id FROM accounts WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM player_sessions WHERE actor=$1)`,[key]);
  if(!rows.length)throw Error('请重新登录');
  return rows[0].id;
}
// A platform switch may have revoked the bearer while the request body was in transit.
export async function requireCurrentSession(tx:Transaction,id:string,access:string){
  const result=await tx.query('SELECT 1 FROM player_sessions WHERE actor=$1 AND access_key=$2',[id,access]);
  if(!result.rows.length)throw Object.assign(Error('请重新登录'),{status:401});
}
export async function prepareLogout(db:PGlite,id:string,token:string){
  const device=randomUUID(),key=digest(token);
  const result=await db.query(`INSERT INTO player_sessions(actor,access_key,device_key) VALUES($1,$2,$3)
    ON CONFLICT(actor) DO UPDATE SET device_key=excluded.device_key WHERE player_sessions.access_key=$2 RETURNING actor`,[id,key,digest(device)]);
  if(!result.rows.length)throw Error('请重新登录');
  return device;
}
export async function revokePlayer(db:PGlite,id:string,token:string){
  await db.query('UPDATE player_sessions SET access_key=null WHERE actor=$1 AND access_key=$2',[id,digest(token)]);
}
export async function resumePlayer(db:PGlite,device:unknown){
  if(typeof device!=='string'||!/^[a-f0-9-]{36}$/.test(device))throw Error('账号凭据已失效');
  const token=randomUUID();
  const result=await db.query(`UPDATE player_sessions s SET access_key=$2 FROM accounts a
    WHERE device_key=$1 AND a.id=s.actor AND NOT a.banned RETURNING s.actor`,[digest(device),digest(token)]);
  if(!result.rows.length)throw Error('账号凭据已失效');
  return token;
}
