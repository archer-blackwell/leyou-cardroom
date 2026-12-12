import {randomUUID} from 'node:crypto';
import type {PGlite,Transaction} from '@electric-sql/pglite';
import {AdminError,type Staff} from './admin-service.ts';
import {staffTransaction,verifyStaffPassword} from './admin-auth.ts';
import {fundState,injectFund} from './economy.ts';
import {checkSession,once,permit,textField,writeAudit} from './admin-security.ts';

const perTicketMax=10000,coinPerYuan=10;
const uidSql="upper(substr(encode(sha256(convert_to('tea-public:'||a.id,'UTF8')),'hex'),1,9))";
type Ticket={id:string;actor:string;uid:string;applicant:string;amount:number;reason:string;status:string};
export async function listTickets(db:PGlite,staff:Staff,q:URLSearchParams){
  permit(staff,'tickets');
  const page=q.get('page')??'0';if(!/^\d{1,7}$/.test(page))throw new AdminError(400,'页码无效');
  return db.transaction(async tx=>{
    await checkSession(tx,staff,'tickets');
    const {rows}=await tx.query(`SELECT t.id,t.uid,coalesce(nullif(a.nickname,''),'茶友'||t.uid) nickname,t.amount,t.reason,t.note,t.status,
      op.username applicant,rev.username reviewer,t.rejection,t.created,t.reviewed,t.amount::float8/$4 AS "valueYuan"
      FROM grant_tickets t JOIN accounts a ON a.id=t.actor JOIN admin_staff op ON op.id=t.applicant LEFT JOIN admin_staff rev ON rev.id=t.reviewer
      WHERE ($1 OR t.applicant=$2) ORDER BY t.created DESC,t.id LIMIT 50 OFFSET $3`,[staff.role==='super',staff.id,Number(page)*50,coinPerYuan]);
    const {rows:[u]}=await tx.query<{quota:number}>('SELECT quota FROM admin_staff WHERE id=$1',[staff.id]);
    return {rows,quota:u.quota,perTicketMax,coinPerYuan};
  });
}
async function createTicket(tx:Transaction,staff:Staff,input:Record<string,unknown>){
  const uid=textField(input.uid,9).toUpperCase(),reason=textField(input.reason),note=input.note?textField(input.note,500):'';
  const amount=input.amount;
  if(typeof amount!=='number'||!Number.isSafeInteger(amount)||amount<1||amount>perTicketMax)throw new AdminError(400,'单次发放须为 1 至 10000 元宝');
  const {rows}=await tx.query<{id:string}>(`SELECT id FROM accounts a WHERE ${uidSql}=$1 LIMIT 2`,[uid]);
  if(rows.length!==1)throw new AdminError(400,'目标 UID 无效，请核对玩家资料');
  if(staff.role==='operations'&&!(await tx.query('UPDATE admin_staff SET quota=quota-$2 WHERE id=$1 AND quota>=$2 RETURNING id',[staff.id,amount])).rows.length)throw new AdminError(409,'可用额度不足');
  const id=randomUUID();
  const {rows:[t]}=await tx.query<Ticket>('INSERT INTO grant_tickets(id,actor,uid,applicant,amount,reason,note) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[id,rows[0].id,uid,staff.id,amount,reason,note]);
  return t;
}
async function approve(tx:Transaction,t:Ticket,staff:Staff){
  if(!(await tx.query('UPDATE fund SET coins=coins-$1 WHERE id=1 AND coins>=$1 RETURNING coins',[t.amount])).rows.length)throw new AdminError(409,'补给基金余额不足，请补足后再审核');
  await tx.query('UPDATE accounts SET coins=coins+$1 WHERE id=$2',[t.amount,t.actor]);
  await tx.query("INSERT INTO ledger(actor,kind,ref,coins) VALUES($1,'admin-grant',$2,$3)",[t.actor,t.id,t.amount]);
  await tx.query("UPDATE grant_tickets SET status='approved',reviewer=$1,reviewed=now() WHERE id=$2",[staff.id,t.id]);
}
export async function readFund(db:PGlite,staff:Staff){
  permit(staff,'fund');return db.transaction(async tx=>{await checkSession(tx,staff,'fund');return fundState(tx);});
}
export async function grantAction(db:PGlite,staff:Staff,input:Record<string,unknown>){
  const action=String(input.action);permit(staff,action);
  return staffTransaction(db,async tx=>{
    await checkSession(tx,staff,action);
    return once(tx,staff,input,async()=>{
      if(action==='fundInject'){
        const reason=textField(input.reason),amount=input.amount;
        if(typeof amount!=='number'||!Number.isSafeInteger(amount)||amount<1||amount>10000000)throw new AdminError(400,'注资数量超出范围');
        await verifyStaffPassword(tx,staff,input.password);
        let state;try{state=await injectFund(tx,staff.id,String(input.key),amount,reason);}catch(e){throw new AdminError(400,(e as Error).message);}
        await writeAudit(tx,staff,input,{amount,reason,verification:'密码'});return {ok:true,...state};
      }
      let t:Ticket,verification='登录会话',status='pending',reason;
      if(action==='reviewGrant'){
        const id=textField(input.id,36);
        if(!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id))throw new AdminError(400,'工单编号无效');
        const {rows:[row]}=await tx.query<Ticket>('SELECT * FROM grant_tickets WHERE id=$1 FOR UPDATE',[id]);
        if(!row||row.status!=='pending')throw new AdminError(409,'工单已处理或不存在');
        if(row.applicant===staff.id)throw new AdminError(403,'申请人与审核人须为不同账号');
        t=row;
        if(input.decision==='reject'){
          reason=textField(input.reason);
          await tx.query("UPDATE grant_tickets SET status='rejected',rejection=$1,reviewer=$2,reviewed=now() WHERE id=$3",[reason,staff.id,t.id]);
          await tx.query('UPDATE admin_staff SET quota=quota+$1 WHERE id=$2',[t.amount,t.applicant]);status='rejected';
        }else if(input.decision!=='approve')throw new AdminError(400,'请选择审核结果');
      }else if(action==='applyGrant'||action==='directGrant'){
        t=await createTicket(tx,staff,input);
      }else throw new AdminError(400,'操作类型无效');
      if(action==='directGrant'||action==='reviewGrant'&&input.decision==='approve'){
        await verifyStaffPassword(tx,staff,input.password);await approve(tx,t,staff);
        status='approved';verification='密码';
      }
      await writeAudit(tx,staff,{...input,id:t.id},{uid:t.uid,amount:t.amount,reason:reason??t.reason,verification});
      return {ok:true,id:t.id,status};
    });
  });
}
