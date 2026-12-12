import type {Transaction} from '@electric-sql/pglite';

const today="(now() AT TIME ZONE 'Asia/Shanghai')::date";
const expiry="("+today+"+interval '3 months')::date";
export const pointSchema=`
CREATE TABLE IF NOT EXISTS point_lots(actor text REFERENCES accounts(id),expires date,qty int NOT NULL CHECK(qty>=0),PRIMARY KEY(actor,expires));
CREATE INDEX IF NOT EXISTS point_due ON point_lots(expires) WHERE qty>0;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS point_hold jsonb;
-- Reconstruct the remaining portion of historical credits, newest first: FIFO debits
-- consumed the oldest part. Multiple earnings on one Beijing date expire together.
WITH grants AS (
 SELECT actor,(day+interval '3 months')::date expires,sum(points)::int qty
 FROM ledger l WHERE points>0 AND NOT EXISTS (SELECT 1 FROM point_lots p WHERE p.actor=l.actor)
 GROUP BY actor,expires
), ranked AS (
 SELECT *,coalesce(sum(qty) OVER (PARTITION BY actor ORDER BY expires DESC ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) newer FROM grants
)
INSERT INTO point_lots SELECT actor,expires,least(qty,a.points-newer)::int FROM ranked JOIN accounts a ON id=actor WHERE a.points>newer;
-- Older local snapshots may contain opening balances without individual credits.
INSERT INTO point_lots SELECT a.id,${expiry},a.points-coalesce(sum(p.qty),0)::int FROM accounts a LEFT JOIN point_lots p ON p.actor=a.id
 GROUP BY a.id HAVING a.points>coalesce(sum(p.qty),0)
 ON CONFLICT(actor,expires) DO UPDATE SET qty=point_lots.qty+EXCLUDED.qty;

CREATE OR REPLACE FUNCTION apply_point_delta() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE needed int := OLD.points-NEW.points; part record; used int;
BEGIN
 IF needed<0 THEN
   INSERT INTO point_lots VALUES(NEW.id,${expiry},-needed)
   ON CONFLICT(actor,expires) DO UPDATE SET qty=point_lots.qty+EXCLUDED.qty;
 ELSE
   FOR part IN SELECT expires,qty FROM point_lots WHERE actor=NEW.id AND qty>0 ORDER BY expires FOR UPDATE LOOP
     used:=least(part.qty,needed);
     UPDATE point_lots SET qty=qty-used WHERE actor=NEW.id AND expires=part.expires;
     needed:=needed-used;
     EXIT WHEN needed=0;
   END LOOP;
   IF needed<>0 THEN RAISE EXCEPTION '积分账目待核对'; END IF;
 END IF;
 RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS wallet_points ON accounts;
CREATE TRIGGER wallet_points AFTER UPDATE OF points ON accounts FOR EACH ROW WHEN (OLD.points IS DISTINCT FROM NEW.points) EXECUTE FUNCTION apply_point_delta();
`;

export async function expirePoints(tx:Transaction,id?:string){
  // The account lock serializes expiry with spending, and the AFTER trigger
  // consumes exactly the same oldest lots as an ordinary debit.
  const due=await tx.query<{id:string}>(`SELECT id FROM accounts WHERE ($1::text IS NULL OR id=$1)
    AND EXISTS(SELECT 1 FROM point_lots WHERE actor=id AND qty>0 AND expires<=${today}) ORDER BY id FOR UPDATE`,[id??null]);
  for(const row of due.rows){
    const {rows:[{amount}]}=await tx.query<{amount:number}>(`SELECT coalesce(sum(qty),0)::int amount FROM point_lots WHERE actor=$1 AND expires<=${today}`,[row.id]);
    if(!amount)continue;
    await tx.query('UPDATE accounts SET points=points-$2 WHERE id=$1',[row.id,amount]);
    await tx.query(`INSERT INTO ledger(actor,kind,ref,coins,points) VALUES($1,'points-expired',${today}::text,0,-$2::int)
      ON CONFLICT(actor,kind,ref) DO UPDATE SET points=ledger.points+EXCLUDED.points`,[row.id,amount]);
  }
}

export async function pointWarning(tx:Transaction,id:string){
  const {rows:[warning]}=await tx.query<{amount:number;date:string|null}>(`SELECT coalesce(sum(qty),0)::int amount,min(expires)::text date
    FROM point_lots WHERE actor=$1 AND qty>0 AND expires>${today} AND expires<=${today}+7`,[id]);
  return warning;
}

type HeldPoints={expires:string;qty:number};
// Reserve the exact expiry dates so cancelling an invitation cannot extend the
// lifetime of the original 120 points, even if midnight passes while waiting.
export async function holdPoints(tx:Transaction,id:string,amount:number){
  const {rows}=await tx.query<HeldPoints>(`SELECT expires::text,least(qty,$2::int-previous)::int qty FROM (
    SELECT expires,qty,coalesce(sum(qty) OVER (ORDER BY expires ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) previous
    FROM point_lots WHERE actor=$1 AND qty>0) lots WHERE previous<$2 ORDER BY expires`,[id,amount]);
  return rows;
}
export async function restoreHold(tx:Transaction,id:string,parts:HeldPoints[]){
  const amount=parts.reduce((total,part)=>total+part.qty,0);
  await tx.query(`UPDATE point_lots SET qty=qty-$2 WHERE actor=$1 AND expires=${expiry}`,[id,amount]);
  for(const {expires,qty} of parts){
    await tx.query('INSERT INTO point_lots VALUES($1,$2,$3) ON CONFLICT(actor,expires) DO UPDATE SET qty=point_lots.qty+EXCLUDED.qty',[id,expires,qty]);
  }
  await expirePoints(tx,id);
}
