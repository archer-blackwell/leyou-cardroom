import type {PGlite} from '@electric-sql/pglite';

export async function report(db:PGlite){
  return db.transaction(async tx=>{
    const {rows:[balance]}=await tx.query(`SELECT (SELECT coins FROM fund WHERE id=1) AS fund,
      (SELECT COALESCE(sum(coins),0)::int FROM accounts) AS players,
      (SELECT COALESCE(sum(premium_cost),0)::int FROM invitations) AS reserved,
      (SELECT COALESCE(sum(amount),0)::float8 FROM fund_injections) AS injected,
      (SELECT COALESCE(sum(coins),0)::int FROM ledger WHERE kind='burn') AS burned`);
    const {rows:flows}=await tx.query(`SELECT day::text,kind,count(*)::int AS entries,
      sum(coins)::int AS coins,sum(points)::int AS points,sum(tickets)::int AS tickets,
      sum(teamtickets)::int AS teamtickets FROM ledger GROUP BY day,kind ORDER BY day DESC,kind`);
    const {rows:games}=await tx.query(`SELECT coalesce(game->>'variant','斗地主') AS variant,practice,count(*)::int AS tables,
      count(*) FILTER(WHERE game->>'phase'='done')::int AS finished FROM rooms GROUP BY variant,practice ORDER BY variant,practice`);
    const {rows:[audit]}=await tx.query(`SELECT count(*)::int AS unmatched FROM accounts a
      LEFT JOIN (SELECT actor,sum(coins) c,sum(points) p,sum(tickets) t,sum(teamtickets) tt FROM ledger GROUP BY actor) l ON a.id=l.actor
      WHERE a.coins<>coalesce(c,0) OR a.points<>coalesce(p,0) OR a.shorttickets<>coalesce(t,0) OR a.teamtickets<>coalesce(tt,0)`);
    return {balance,audit,games,flows};
  });
}
