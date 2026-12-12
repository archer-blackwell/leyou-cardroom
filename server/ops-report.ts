import type {Transaction} from '@electric-sql/pglite';
export const publicUid=(alias:string)=>"upper(substr(encode(sha256(convert_to('tea-public:'||"+alias+".id,'UTF8')),'hex'),1,9))";
const day="(now() AT TIME ZONE 'Asia/Shanghai')::date";
export async function operationsReport(tx:Transaction,days:number,ch:string){
  const {rows:daily}=await tx.query<any>(`WITH dates AS (SELECT (${day}-n)::date AS day FROM generate_series(0,$1::int-1)n),
  users AS (SELECT * FROM accounts WHERE $2='' OR channel=$2),
  flows AS (SELECT l.* FROM ledger l JOIN users a ON a.id=l.actor),
  ads AS (SELECT day,count(*)::int shown,count(finished)::int completed,CASE WHEN count(ecpm)=count(*) THEN sum(ecpm)/1000 END estimated FROM ad_views WHERE $2='' OR channel=$2 GROUP BY day),
  active AS (SELECT day,count(*)::int active FROM marketing_active m JOIN users a ON a.id=m.actor GROUP BY day),
  cash AS (SELECT (paid_at AT TIME ZONE 'Asia/Shanghai')::date AS day,sum(amount) gross,count(*) orders FROM payment_receipts p JOIN users a ON a.id=p.actor WHERE NOT simulated GROUP BY 1),
  first_paid AS (SELECT actor,(min(paid_at) AT TIME ZONE 'Asia/Shanghai')::date AS day FROM payment_receipts WHERE NOT simulated GROUP BY actor),
  cohorts AS (SELECT l.day,count(*)::int joined,count(f.actor)::int converted FROM flows l LEFT JOIN first_paid f USING(actor,day) WHERE kind='opening' GROUP BY l.day),
  totals AS (SELECT day,sum(greatest(coins,0)) coin_in,sum(greatest(-coins,0)) coin_out,sum(greatest(points,0)) point_in,sum(greatest(-points,0)) point_out,
   sum(coins) FILTER(WHERE kind IN ('manual-grant','admin-grant','backend-grant','admin-mail')) manual,
   sum(greatest(coins,0)) FILTER(WHERE kind NOT IN ('settle') AND kind NOT LIKE '%refund%' AND kind NOT LIKE '%cancel%') fund_spend,
   count(*) FILTER(WHERE kind='gift') simulated_orders,count(*) FILTER(WHERE kind='ad-free' OR kind='adFree' OR kind='shop-ad-free') ad_free FROM flows GROUP BY day)
  SELECT d.day::text,coalesce(active,0) active,coalesce(joined,0) joined,coalesce(converted,0) converted,coalesce(gross,0)::float8 gross,coalesce(orders,0)::int orders,
   coalesce(shown,0) shown,coalesce(completed,0) completed,estimated::float8,coalesce(simulated_orders,0)::int simulated_orders,
   coalesce(coin_in,0)::int coin_in,coalesce(coin_out,0)::int coin_out,coalesce(point_in,0)::int point_in,coalesce(point_out,0)::int point_out,coalesce(fund_spend,0)::int fund_spend,coalesce(manual,0)::int manual,coalesce(ad_free,0)::int ad_free
   FROM dates d LEFT JOIN totals USING(day) LEFT JOIN active USING(day) LEFT JOIN ads USING(day) LEFT JOIN cash USING(day) LEFT JOIN cohorts USING(day) ORDER BY d.day DESC`,[days,ch]);
  const {rows:alerts}=await tx.query(`SELECT day::text,t.kind,left(t.tag,10) tag,count(*)::int shown,max(limit_at_start) threshold FROM ad_views
    CROSS JOIN LATERAL (VALUES ('网络',ip_tag),('设备',device_tag)) AS t(kind,tag)
    WHERE day>${day}-$1::int AND t.tag IS NOT NULL GROUP BY day,t.kind,t.tag HAVING count(*)>max(limit_at_start) ORDER BY day DESC,shown DESC LIMIT 100`,[days]);
  const {rows:games}=await tx.query<any>(`SELECT coalesce(game->>'variant','斗地主') variant,count(*)::int tables,
    count(*) FILTER(WHERE sample.room IS NOT NULL OR NOT practice AND NOT coalesce((terms->>'social')::boolean,false))::int matches, avg(extract(epoch from sample.started-sample.queued_at))::float8 wait,
    count(*) FILTER(WHERE sample.ai)::int ai
    FROM rooms LEFT JOIN match_samples sample ON sample.room=rooms.id WHERE (created AT TIME ZONE 'Asia/Shanghai')::date=${day} AND ($1='' OR EXISTS(SELECT 1 FROM accounts a WHERE seats ? a.id AND a.channel=$1)) GROUP BY 1 ORDER BY tables DESC`,[ch]);
  const {rows:funnel}=await tx.query(`SELECT kind,count(*)::int n FROM ops_events e JOIN accounts a ON a.id=e.actor WHERE at>=(now() AT TIME ZONE 'Asia/Shanghai')::date AT TIME ZONE 'Asia/Shanghai' AND ($1='' OR a.channel=$1) GROUP BY kind`,[ch]);
  const {rows:retention}=await tx.query<any>(`SELECT n, count(l.actor)::int cohort,count(m.actor)::int returned FROM (VALUES(1),(7))g(n) LEFT JOIN
    (SELECT l.* FROM ledger l JOIN accounts a ON a.id=l.actor WHERE kind='opening' AND ($1='' OR channel=$1))l ON l.day=${day}-n
    LEFT JOIN marketing_active m ON m.actor=l.actor AND m.day=${day} GROUP BY n ORDER BY n`,[ch]);
  const {rows:[health]}=await tx.query<any>(`WITH users AS (SELECT id FROM accounts WHERE $1='' OR channel=$1), gaps AS
    (SELECT e.actor,min(e.at) since FROM ops_events e JOIN users u ON u.id=e.actor WHERE e.kind='gap' AND e.at BETWEEN now()-interval '2 days' AND now()-interval '24 hours' GROUP BY e.actor)
    SELECT (SELECT count(*) FROM gaps)::int bankrupt,(SELECT count(*) FROM gaps g WHERE EXISTS(SELECT 1 FROM ops_events x WHERE x.actor=g.actor AND x.kind='hall-enter' AND x.at>g.since AND x.at<=g.since+interval '24 hours'))::int returned,
    (SELECT count(*) FROM operations o JOIN users u ON u.id=o.actor WHERE command->>'kind'='leave' AND EXISTS(SELECT 1 FROM rooms r WHERE r.id=command->>'room' AND (r.created AT TIME ZONE 'Asia/Shanghai')::date=${day}))::int exits,
    (SELECT count(*) FROM rooms r JOIN users u ON seats ? u.id WHERE (r.created AT TIME ZONE 'Asia/Shanghai')::date=${day} AND game->>'variant' IN ('保皇','够级'))::int teamseats`,[ch]);
  const {rows:large}=await tx.query(`SELECT ${publicUid('a')} uid,p.paid_at,p.amount FROM payment_receipts p JOIN accounts a ON a.id=p.actor WHERE NOT p.simulated AND amount>=500 AND ($1='' OR a.channel=$1) AND (paid_at AT TIME ZONE 'Asia/Shanghai')::date>${day}-$2::int ORDER BY paid_at DESC LIMIT 30`,[ch,days]);
  return {health,large,daily:daily.map(r=>({...r,completion:r.shown?r.completed/r.shown:null,conversion:r.joined?r.converted/r.joined:null,arpu:r.active?r.gross/r.active:null})),alerts,games,funnel,retention};
}
export function csv(rows:Record<string,unknown>[],columns:Record<string,string>){
  const quote=(v:unknown)=>{let s=v==null?'':String(v);if(typeof v==='string'&&/^[\s]*[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
  return '\uFEFF'+[Object.values(columns).map(quote).join(','),...rows.map(r=>Object.keys(columns).map(k=>quote(r[k])).join(','))].join('\r\n');
}
export async function exportRows(tx:Transaction,q:URLSearchParams){
  const type=q.get('type')||'finance',from=q.get('from'),to=q.get('to'),uid=q.get('uid')||'',variant=q.get('variant')||'';
  if(!from||!to||![from,to].every(v=>/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v)))||from>to||Date.parse(to)-Date.parse(from)>366*86400000)throw Error('请选择一年内的日期范围');
  if(type==='compliance'){const {rows}=await tx.query<any>("SELECT (created AT TIME ZONE 'Asia/Shanghai')::date::text AS day,ageprofile,count(*)::int sessions FROM rooms JOIN accounts a ON seats ? a.id WHERE ageprofile IN ('teen','child','unverified') AND (created AT TIME ZONE 'Asia/Shanghai')::date BETWEEN $1 AND $2 GROUP BY 1,ageprofile ORDER BY 1",[from,to]);return csv(rows,{day:'日期',ageprofile:'防沉迷身份',sessions:'参与局数'});}
  if(type==='assets'){const {rows}=await tx.query<any>(`SELECT l.day::text,${publicUid('a')} uid,l.kind,l.ref,l.coins,l.points,l.tickets,l.teamtickets FROM ledger l JOIN accounts a ON a.id=l.actor WHERE day BETWEEN $1 AND $2 AND ($3='' OR ${publicUid('a')}=upper($3)) ORDER BY day,recorded_at`,[from,to,uid]);
    return csv(rows,{day:'日期',uid:'UID',kind:'变动类型',ref:'业务参考',coins:'元宝变动',points:'积分变动',tickets:'场次券',teamtickets:'团队券'});}
  if(type==='games'){const {rows}=await tx.query<any>(`SELECT r.id,coalesce(game->>'variant','斗地主') variant,${publicUid('a')} uid,l.day::text,l.coins,
      coalesce((SELECT p.coins FROM ledger p WHERE p.actor=a.id AND p.ref=r.id AND p.kind='double-win'),0) bonus,
      coalesce((SELECT p.coins FROM ledger p WHERE p.actor=a.id AND p.ref=r.id AND p.kind='loss-waiver'),0) refund,
      result->'theory'->>(pos.n::int-1) theory FROM rooms r CROSS JOIN LATERAL jsonb_array_elements_text(seats) WITH ORDINALITY pos(member,n) JOIN accounts a ON a.id=member JOIN ledger l ON l.actor=a.id AND l.ref=r.id AND l.kind='settle' WHERE l.day BETWEEN $1 AND $2 AND ($3='' OR coalesce(game->>'variant','斗地主')=$3) ORDER BY l.day,r.id,pos.n`,[from,to,variant]);
    return csv(rows,{day:'日期',id:'局号',variant:'玩法',uid:'UID',theory:'理论输赢',coins:'实际划转',bonus:'双倍卡补贴',refund:'免扣券返还'});}
  if(type!=='finance')throw Error('报表类型无效');
  const {rows}=await tx.query<any>(`WITH d AS(SELECT generate_series($1::date,$2::date,'1 day')::date AS day),cash AS(SELECT (paid_at AT TIME ZONE 'Asia/Shanghai')::date AS day,sum(amount) amount FROM payment_receipts WHERE NOT simulated GROUP BY 1),
    flows AS(SELECT day,sum(coins) FILTER(WHERE kind IN ('manual-grant','admin-grant','backend-grant','admin-mail'))/10.0 manual,count(*) FILTER(WHERE kind='gift')*6 simulated FROM ledger GROUP BY day)
    SELECT d.day::text,coalesce(amount,0) amount,coalesce(manual,0) manual,coalesce(simulated,0) simulated FROM d LEFT JOIN cash USING(day) LEFT JOIN flows USING(day) ORDER BY d.day`,[from,to]);
  return csv(rows,{day:'日期',amount:'真实充值金额（元）',manual:'后台人工发放折合价值（元）',simulated:'模拟首充金额（元）'});
}
