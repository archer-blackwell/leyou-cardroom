import {captureTrustRules,trustDeadline,winPercents,trustPayout,type TrustRules} from './trustee.ts';
import {readLevels,type Levels} from './audio-levels.ts';
import {linkSchema,resolvePlayer,type VerifiedPlayer} from './platform-identity.ts';
import {playerSessionSchema,requireCurrentSession} from './player-session.ts';
import {playerHistory} from './player-history.ts';
import {mailboxState} from './hall-content.ts';
import {securitySchema} from './admin-security.ts';
import {listenRoom,notifyRoom} from './room-watch.ts';
import {botProfile,preferences} from './table-public.ts';
import {applyTurn,type TableEvent} from './turn-event.ts';
import {cardHints} from './card-hints.ts';
import {profileSchema,saveProfile,publicProfile,type ProfileEdit} from './profile.ts';
import { createHash, randomUUID, scryptSync } from 'node:crypto';
import {findTeaPhrase} from '../client/assets/TeaPhrases.ts';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { deal, practiceMove, timeoutMove, landlordOps, type Game, type Move } from './game.ts';
import { settle } from './settlement.ts';
import { seatCount, regionalView, regionalHints, regionBot, regionTimeout, won, type Regional, type RegionalAction } from './regional.ts';
import { arrange, startRegional, regionalPayout } from './regional-room.ts';
import {checkInView,makeup,signToday} from './check-in.ts';
import {pointSchema,pointWarning,expirePoints} from './point-wallet.ts';
import { reward,matchPoints,grant } from './rewards.ts';
import { checkAccess,localProfile,type AgeProfile } from './access.ts';
import { friendSchema,friend,currentInvite,expireInvites,type FriendAction } from './friends.ts';

import {adminSchema,channelSettings,inbox,claimMail,adStarted,adFinished,observeActive,type AdContext} from './admin-economy.ts';
import {readMaterials} from './materials.ts';
import {venueConfig} from './venue-config.ts';
import {fortuneSchema,consumeItem,doubleWins,drawFortune,fortuneView,reimburseLoss,settlementPerks} from './tea-fortune.ts';
import {openingDeal,useStock,type ItemAction} from './use-stock.ts';
import {expireStock,inventory,library,stockSchema} from './inventory.ts';
import {buy,catalogFor,shopSchema} from './tea-shop.ts';
import {outfitSchema,outfitsFor,equipItem} from './outfit.ts';
import {defaultEconomy,economySchema,economyFor,accountEconomy,perksFor,useHighTicket,exchange,type Economy} from './economy.ts';
export const BASE=1;
function stake(levels:Economy['tiers'],index=0){if(!Number.isInteger(index)||!levels[index])throw Error('场次无效');return levels[index];}
export type Command = ItemAction | ProfileEdit | FriendAction | {kind:'equip';sku:string;wear:boolean} | {kind:'claimMail';mail:string} | {kind:'adStart'| 'ad';view?:string} | {kind:'fortune';revision:number} | {kind:'lossWaiver';room:string} | {kind:'adPass'} | {kind:'buy';sku:string;currency?:'coins'|'points';quote?:number} | {kind:'exchange';coins:number} | {kind:'adFree'|'adSkip'} | {kind:'makeup';day?:string;useCard?:boolean} | {kind:'match';useTicket?:boolean;tier?:number} | { kind: 'practice' | 'cancel' | 'coupon' | 'signin' | 'gift' | 'shortticket' | 'teamticket' } |
  {kind:'leave'|'away'; room:string} | {kind:'trustee';room:string;enabled:boolean} | {kind:'phrase';room:string;cue:string} | { kind:'audio'; music:boolean; sound:boolean; voice?:boolean;levels?:Levels } | {kind:'regional';variant:string; practice?:boolean;useTicket?:boolean;tier?:number} |
  { kind: 'move'; room: string; version: number; action: Move | RegionalAction };
type Account = { id: string; channel:string; cooldown:Date|null; banned:boolean; ageprofile:AgeProfile; coins: number; tier?:number; points: number; spendable:number; room: string | null; waiting: boolean;queued_at?:Date;queue?:string; music:boolean; sound:boolean;voice:boolean|null;audio_levels:Levels|null;shorttickets:number;teamtickets:number;useticket:boolean };
type Terms = Partial<TrustRules> & { version: number; tier?:number;tierName?:string;minimum?:number;charged?:number[];social?:boolean; turnSeconds?:number; base: number; zeroOpeningCap: number };
// Rooms created before terms were persisted all used this economy configuration.
const originalTerms: Terms = { version: 1, base: 50, zeroOpeningCap: 100 };
const THINK_MS=1_600;
const PASS_MS=350;
type PhraseEvent = {cue:string;seq:string;seat:number;at:number};
type Room = { matched:boolean; events:TableEvent[]; deadline:Date;missed:Record<number,number>;phrase?:PhraseEvent & {recent?:PhraseEvent[]};terms: Terms | null; id: string; seats: string[]; opening: number[]; game: Game; practice: boolean; result: any };

export async function database(path?: string) {
  const db = new PGlite(path);
  await db.exec(`
    CREATE TABLE IF NOT EXISTS accounts(id text PRIMARY KEY, coins int NOT NULL CHECK(coins>=0),
      points int NOT NULL CHECK(points>=0), room text, waiting boolean NOT NULL DEFAULT false, queued_at timestamptz);
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS ageprofile text NOT NULL DEFAULT 'adult';
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS tier int NOT NULL DEFAULT 0;
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS away boolean NOT NULL DEFAULT false;
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS trustroom text;
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS seen timestamptz NOT NULL DEFAULT now();
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS audio_levels jsonb;
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS music boolean NOT NULL DEFAULT true;
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS sound boolean NOT NULL DEFAULT true;
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS voice boolean;
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS useticket boolean NOT NULL DEFAULT false;
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS lastgouji text;
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS cooldown timestamptz;
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS queue text NOT NULL DEFAULT '斗地主';
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS shorttickets int NOT NULL DEFAULT 0 CHECK(shorttickets>=0);
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS teamtickets int NOT NULL DEFAULT 0 CHECK(teamtickets>=0);
    ALTER TABLE accounts ADD COLUMN IF NOT EXISTS streak int NOT NULL DEFAULT 0;
    CREATE TABLE IF NOT EXISTS rooms(id text PRIMARY KEY, seats jsonb NOT NULL, opening jsonb NOT NULL,
      game jsonb NOT NULL, practice boolean NOT NULL, result jsonb);
    ALTER TABLE rooms ADD COLUMN IF NOT EXISTS created timestamptz NOT NULL DEFAULT now();
    ALTER TABLE rooms ADD COLUMN IF NOT EXISTS phrase jsonb;
    CREATE TABLE IF NOT EXISTS room_moves(room_id text REFERENCES rooms(id),version int NOT NULL,seat int NOT NULL,
      action jsonb NOT NULL,source text NOT NULL,at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(room_id,version));
    ALTER TABLE room_moves ADD COLUMN IF NOT EXISTS public_event jsonb;
    ALTER TABLE rooms ADD COLUMN IF NOT EXISTS finished timestamptz;
    ALTER TABLE rooms ADD COLUMN IF NOT EXISTS events jsonb NOT NULL DEFAULT '[]';
    CREATE INDEX IF NOT EXISTS room_members ON rooms USING gin(seats);
    ALTER TABLE rooms ADD COLUMN IF NOT EXISTS deadline timestamptz NOT NULL DEFAULT (now()+interval '15 seconds');
    ALTER TABLE rooms ADD COLUMN IF NOT EXISTS missed jsonb NOT NULL DEFAULT '{}';
    CREATE INDEX IF NOT EXISTS room_active_deadline ON rooms(deadline) WHERE game->>'phase'<>'done';
    ALTER TABLE rooms ADD COLUMN IF NOT EXISTS terms jsonb;
    CREATE OR REPLACE FUNCTION room_commitment(member text) RETURNS int LANGUAGE sql STABLE AS $fn$
      SELECT coalesce(sum(CASE WHEN r.game ? 'variant' THEN least((r.opening->>(s::int))::int,coalesce((r.terms->>'base')::int,1))
        ELSE (r.opening->>(s::int))::int END),0)::int
      FROM rooms r CROSS JOIN LATERAL jsonb_array_elements_text(r.game->'auto') s
      WHERE r.seats ? member AND r.seats->>(s::int)=member AND r.game->>'phase'<>'done' AND NOT r.practice
        AND NOT coalesce((r.terms->>'social')::boolean,false) AND coalesce(r.game->>'variant','') NOT IN ('血战到底','推倒胡')
    $fn$;
    CREATE TABLE IF NOT EXISTS operations(actor text, key text, command jsonb NOT NULL, PRIMARY KEY(actor,key));
    ALTER TABLE operations ADD COLUMN IF NOT EXISTS receipt jsonb;
    CREATE TABLE IF NOT EXISTS ledger(actor text, kind text, coins int NOT NULL, points int NOT NULL DEFAULT 0,
      ref text NOT NULL, day date DEFAULT (now() AT TIME ZONE 'Asia/Shanghai')::date, PRIMARY KEY(actor,kind,ref));
    ALTER TABLE ledger ADD COLUMN IF NOT EXISTS tickets int NOT NULL DEFAULT 0;
    ALTER TABLE ledger ADD COLUMN IF NOT EXISTS teamtickets int NOT NULL DEFAULT 0;
    CREATE TABLE IF NOT EXISTS fund(id int PRIMARY KEY, coins int NOT NULL CHECK(coins>=0));
    INSERT INTO fund VALUES (1,1000000) ON CONFLICT DO NOTHING;`);
  await db.exec(friendSchema+shopSchema+fortuneSchema+outfitSchema+stockSchema+adminSchema+securitySchema);
  await db.exec(profileSchema+economySchema+playerSessionSchema+linkSchema);
  // Older team rooms kept departed users linked to the room while their trustee continued to play.
  await db.exec(`UPDATE accounts a SET room=null,trustroom=null,away=false FROM rooms r WHERE a.room=r.id
    AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(r.game->'auto') seat WHERE r.seats->>(seat::int)=a.id)`);
  await db.exec(`WITH legacy AS (
    SELECT r.id,jsonb_object_agg((s.ord-1)::text,floor(extract(epoch from now())*1000)) started
    FROM rooms r CROSS JOIN LATERAL jsonb_array_elements_text(r.seats) WITH ORDINALITY s(member,ord)
    LEFT JOIN accounts a ON a.id=s.member
    WHERE game->>'phase'<>'done' AND (a.trustroom=r.id OR game->'auto' @> to_jsonb((s.ord-1)::int))
    AND NOT coalesce(game->'trustSince','{}') ? ((s.ord-1)::text) GROUP BY r.id)
    UPDATE rooms r SET game=jsonb_set(game,'{trustSince}',coalesce(game->'trustSince','{}')||legacy.started)
    FROM legacy WHERE legacy.id=r.id`);
  await db.transaction(tx=>tx.exec(pointSchema));
  return db;
}
export const identity = (token: string) => createHash('sha256').update(token).digest('hex');

async function credit(tx:Transaction,id:string,kind:'ad'|'practice'|'opening',ref:string,opening=10,winPercent=100){
  const p=await accountEconomy(tx,id);
  const {rows:[u]}=await tx.query<{coins:number;ad_limit:number;ad_enabled:boolean}>('SELECT a.coins,l.ad_limit,l.ad_enabled FROM accounts a JOIN channel_limits l USING(channel) WHERE id=$1',[id]);
  const amount=kind==='opening'?opening:kind==='practice'?trustPayout(1,winPercent):u.coins<p.bankruptcyThreshold?p.bankruptcyAdCoins:p.adCoins;
  if(kind!=='opening'){
    if(kind==='ad'&&!u.ad_enabled)throw Error('该渠道视频补给暂未开放');
    const {rows:[d]}=await tx.query<{n:number}>("SELECT count(*)::int n FROM ledger WHERE actor=$1 AND kind=$2 AND day=(now() AT TIME ZONE 'Asia/Shanghai')::date",[id,kind]);
    if(kind==='practice'&&(d.n>=1||!(await tx.query('SELECT 1 FROM fund WHERE id=1 AND coins>=$1 FOR UPDATE',[amount])).rows.length))return 0;
    if(kind==='ad'&&d.n>=u.ad_limit){
      if(!ref.startsWith('video:')||(await library(tx)).adMode!=='extra')throw Error('今日补给已用完');
      await consumeItem(tx,id,'ad-pass');
    }
  }
  await grant(tx,id,kind,amount,kind==='opening'?p.openingPoints:kind==='ad'?p.adPoints:0,0,0,ref);
  if(kind==='opening')await tx.query("INSERT INTO inventory VALUES($1,'welcome-box',1) ON CONFLICT DO NOTHING",[id]);
  return amount;
}

export async function login(db: PGlite, profile:'player'|'threshold'='player',channel='wechat',needsRegion=false) {
  const token = randomUUID(), id = identity(token), age=localProfile();
  await db.transaction(async tx => {
    const settings=await channelSettings(tx,channel);
    await tx.query('INSERT INTO accounts(id,coins,points,ageprofile,channel,needs_region) VALUES($1,0,0,$2,$3,$4)',[id,age,channel,needsRegion]);
    await observeActive(tx,id);
    await credit(tx,id,'opening',id,profile==='threshold'?BASE:settings.opening);
  });
  return token;
}
export function wechatSession(db:PGlite,openId:string){
  return platformSession(db,{channel:'wechat',openId});
}
export async function platformSession(db:PGlite,p:VerifiedPlayer){
  const token=randomUUID();
  await db.transaction(async tx=>{
    const {actor,created}=await resolvePlayer(tx,p);
    if(created){
      await observeActive(tx,actor);
      await credit(tx,actor,'opening',actor,(await channelSettings(tx,p.channel)).opening);
    }
    await tx.query(`INSERT INTO player_sessions(actor,access_key,device_key) VALUES($1,$2,$3)
      ON CONFLICT(actor) DO UPDATE SET access_key=excluded.access_key`,[actor,identity(token),identity(randomUUID())]);
  });
  return token;
}
async function account(tx: Transaction, id: string) {
  const { rows } = await tx.query<Account>('SELECT *,coins-room_commitment(id) spendable FROM accounts WHERE id=$1 FOR UPDATE',[id]);
  if (!rows.length) throw Error('请重新登录');
  if(rows[0].banned)throw Error('账号已封禁，请联系客服');
  return rows[0];
}
async function room(tx: Transaction, id: string) {
  return (await tx.query<Room>('SELECT r.*,EXISTS(SELECT 1 FROM match_samples m WHERE m.room=r.id) matched FROM rooms r WHERE r.id=$1 FOR UPDATE OF r',[id])).rows[0];
}
function entryMode(r:Room){
  return r.terms?.social?'friend':r.practice&&!r.matched?'practice':'match';
}
async function exitPointCost(tx:Transaction,r:Room,id:string){
  if(entryMode(r)==='practice')return 0;
  const admission=await tx.query("SELECT 1 FROM ledger WHERE actor=$1 AND ref=$2 AND kind IN ('admit','high-ticket-used') LIMIT 1",[id,r.id]);
  return admission.rows.length?0:1;
}

async function start(tx: Transaction, users: Account[], practice: boolean,level:Economy['tiers'][number],tier:number) {
  if (!practice && (users.length !== 3 || users.some(u => u.spendable < level.minimum))) throw Error('请先补给');
  const seats = users.map(u => u.id), opening = users.map(u => u.spendable);
  if(practice)while(seats.length<3){seats.push('bot'+seats.length);opening.push(0);}
  const id = randomUUID(), game = await openingDeal(tx,seats,deal);
  const charged=users.map(u=>practice||u.useticket?0:level.fee);charged.forEach((fee,i)=>opening[i]-=fee);
  await tx.query('INSERT INTO rooms(id,seats,opening,game,practice,terms) VALUES($1,$2,$3,$4,$5,$6)',
    [id,JSON.stringify(seats),JSON.stringify(opening),JSON.stringify(game),practice,JSON.stringify({...originalTerms,...await captureTrustRules(tx,users[0].channel),tier,tierName:level.name,minimum:level.minimum,charged,fee:level.fee,base:level.base,zeroOpeningCap:level.base*2})]);
  for (const [i,u] of users.entries()) {
    const high=!practice&&u.tier===2&&u.useticket&&await useHighTicket(tx,u.id,id);
    const fee=charged[i],ticket=Number(!practice && u.useticket&&!high);
    const ok=await tx.query('UPDATE accounts SET room=$1,waiting=false,useticket=false,shorttickets=shorttickets-$3,coins=coins-$4 WHERE id=$2 AND shorttickets>=$3 AND coins>=$4 RETURNING id',[id,u.id,ticket,fee]);
    if(!ok.rows.length)throw Error('短局场次券不足');
    if(fee)await tx.query('UPDATE fund SET coins=coins+$1 WHERE id=1',[fee]);
    if(ticket||fee)await tx.query("INSERT INTO ledger(actor,kind,ref,coins,tickets) VALUES($1,'admit',$2,$3,$4)",[u.id,id,-fee,-ticket]);
  }
}

async function settlementBalances(tx:Transaction,r:Room){
  const members=await tx.query<{id:string;coins:number}>('SELECT id,coins FROM accounts WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',[r.seats]);
  const balances=new Map(members.rows.map(p=>[p.id,p.coins]));
  return r.seats.map((id,i)=>Math.min(r.opening[i],balances.get(id)??0));
}

async function finish(tx: Transaction, r: Room, percent:number[]) {
  const g = r.game, won = g.winner === g.landlord;
  if (r.practice) {
    const bonuses:number[]=[];
    for(const [i,member] of r.seats.entries())bonuses.push(!member.startsWith('bot')&&!g.auto?.includes(i)&&won===(g.landlord===i)?await credit(tx,member,'practice',r.id,0,percent[i]):0);
    return {bonus:bonuses[0],bonuses,winner:g.winner};
  }
  // New matches enforce the stake, including ticket admissions. Older rooms may contain a zero opening.
  const terms = r.terms ?? originalTerms;
  const audit = settle(await settlementBalances(tx,r),g.landlord,won,terms.base*g.bid*g.multiplier,
    r.opening.map(n => n === 0 ? terms.zeroOpeningCap : Number.MAX_SAFE_INTEGER));
  const trustWithheld=audit.received.map((gross,i)=>gross-trustPayout(gross,percent[i]));
  const trustBurn=trustWithheld.reduce((sum,n)=>sum+n,0),capBurn=audit.burned;
  audit.burned+=trustBurn;
  for (const [i,id] of r.seats.entries()) {
    audit.received[i]-=trustWithheld[i];
    const delta = audit.received[i]-audit.paid[i];
    await tx.query('UPDATE accounts SET coins=coins+$1 WHERE id=$2',[delta,id]);
    await tx.query("INSERT INTO ledger(actor,kind,coins,ref) VALUES($1,'settle',$2,$3)",[id,delta,r.id]);
  }
  if (audit.burned) await tx.query("INSERT INTO ledger(actor,kind,coins,ref) VALUES('sink','burn',$1,$2)",[audit.burned,r.id]);
  const active=r.seats.filter((_,i)=>!g.auto?.includes(i));
  await matchPoints(tx,active,active.map(id=>won===(r.seats.indexOf(id)===g.landlord)));
  return {...audit,terms,trustWithheld,capBurn,burnReason:trustBurn?(capBurn?'cap-and-trustee':'trustee'):capBurn?'zero-opening-cap':null};
}

async function settleRegional(tx:Transaction,r:Room,g:Regional,percent:number[]){
  const auto=g.auto??[];
  if(r.terms?.social){r.result={amounts:r.seats.map(()=>0)};return;}
  if(r.practice){
    const bonuses:number[]=[];
    for(const [i,id] of r.seats.entries()){
      bonuses.push(!id.startsWith('bot')&&!auto.includes(i)&&won(g,i)?await credit(tx,id,'practice',r.id,0,percent[i]):0);
    }
    r.result={bonuses};return;
  }
  r.result=await regionalPayout(tx,g,r.seats,await settlementBalances(tx,r),r.terms?.base??BASE,r.id,percent);
  const active=r.seats.filter((_,i)=>!auto.includes(i));
  await matchPoints(tx,active,active.map(id=>won(g,r.seats.indexOf(id))));
}

async function advance(tx:Transaction,r:Room,seat:number,action:RegionalAction|Move,source:'manual'|'timeout'|'automatic'){
  const game=r.game as Game|Regional;
  const event=applyTurn(game,seat,action,source);
  if(game.phase==='done'){
    const percent=await winPercents(tx,r);
    if('variant' in game)await settleRegional(tx,r,game,percent);
    else r.result=await finish(tx,r,percent);
    if(!r.practice&&!r.terms?.social){await expireStock(tx);await doubleWins(tx,r.id);}
    const disconnected=await tx.query<{id:string}>("SELECT id FROM accounts WHERE room=$1 AND (away OR seen<=now()-interval '6 seconds')",[r.id]);
    r.result.offlineSeats=disconnected.rows.map(p=>r.seats.indexOf(p.id)).filter(i=>i>=0&&!game.auto?.includes(i));
  }
  await tx.query('INSERT INTO room_moves(room_id,version,seat,action,source,public_event) VALUES($1,$2,$3,$4,$5,$6)',
    [r.id,game.version,seat,JSON.stringify(action),source,JSON.stringify(event)]);
  if(source==='manual')delete r.missed[seat];
  if(source==='timeout'){
    r.missed[seat]=(r.missed[seat]??0)+1;
    if(r.missed[seat]>=2&&game.phase!=='done'){
      (game.trustSince??={})[seat]??=Date.now();
      await tx.query('UPDATE accounts SET trustroom=$1 WHERE id=$2 AND room=$1',[r.id,r.seats[seat]]);
    }
  }
  game.forcedPass=mustPass(game);
  r.events=[...(r.events||[]).slice(-31),event];
  await tx.query(`UPDATE rooms SET game=$1,result=$2,missed=$3,deadline=clock_timestamp()+make_interval(secs=>$7),
    events=$5,finished=CASE WHEN $6 THEN clock_timestamp() ELSE finished END WHERE id=$4`,
    [JSON.stringify(r.game),JSON.stringify(r.result),JSON.stringify(r.missed),r.id,JSON.stringify(r.events),r.game.phase==='done',r.terms?.turnSeconds??15]);
}

// The room row is locked by the caller. Timers and requests share the same action/settlement transaction.
async function tickRoom(tx:Transaction,r:Room){
  if(r.game.phase==='done')return;
  const remaining=r.deadline.getTime()-Date.now();
  const elapsed=(r.terms?.turnSeconds??15)*1000-remaining;
  if(elapsed<PASS_MS)return;
  if(r.game.forcedPass===undefined&&r.game.phase==='play'){
    r.game.forcedPass=mustPass(r.game);
    await tx.query('UPDATE rooms SET game=$1 WHERE id=$2',[JSON.stringify(r.game),r.id]);
  }
  if(r.game.forcedPass){await advance(tx,r,r.game.turn,{kind:'pass'},'automatic');return true;}
  if(elapsed<THINK_MS)return;
  const seat=r.game.turn,id=r.seats[seat],g=r.game as unknown as Regional;
  const handedOff=id.startsWith('bot')||g.auto?.includes(seat);
  const presence=handedOff?null:(await tx.query<{trusted:boolean;offline:boolean;expired:boolean}>(`SELECT trustroom=$2 trusted,
    away OR seen<=now()-interval '6 seconds' offline,seen<=now()-interval '30 seconds' expired FROM accounts WHERE id=$1 AND room=$2`,[id,r.id])).rows[0];
  const automated=handedOff||presence?.trusted||presence?.expired;
  if(!automated&&remaining>0)return;
  const action='variant' in r.game?(automated?regionBot(g):regionTimeout(g)):
    (automated?practiceMove(r.game):timeoutMove(r.game));
  // During the reconnection window a turn still expires normally, without counting against the absent player's manual timeout streak.
  await advance(tx,r,seat,action,automated||presence?.offline?'automatic':'timeout');return true;
}

async function fillQueues(tx:Transaction,only?:string){
  const groups=await tx.query<{queue:string;tier:number;channel:string}>(`SELECT queue,tier,channel FROM accounts WHERE waiting
    AND queued_at<=now()-interval '4 seconds' AND ($1::text IS NULL OR (queue,tier,channel) IN
    (SELECT queue,tier,channel FROM accounts WHERE waiting AND id=$1)) GROUP BY queue,tier,channel`,[only??null]);
  for(const {queue,tier,channel} of groups.rows){
    const level=stake((await economyFor(tx,channel)).tiers,tier),size=seatCount(queue);
    await tx.query('UPDATE accounts SET waiting=false WHERE waiting AND queue=$1 AND tier=$2 AND channel=$3 AND coins-room_commitment(id)<$4',[queue,tier,channel,level.minimum]);
    const {rows}=await tx.query<Account>(`SELECT *,coins-room_commitment(id) spendable FROM accounts WHERE waiting AND queue=$1 AND tier=$2
      AND channel=$5 AND NOT banned AND coins-room_commitment(id) >= $3 ORDER BY queued_at,id LIMIT $4 FOR UPDATE`,[queue,tier,level.minimum,size,channel]);
    if(!rows.length||!rows[0].queued_at||rows[0].queued_at.getTime()>Date.now()-4000)continue;
    if(queue==='斗地主')await start(tx,rows,rows.length<size,level,tier);
    else await startRegional(tx,rows,queue,rows.length<size,level,tier);
    await tx.query('INSERT INTO match_samples SELECT room,$2::timestamptz,clock_timestamp(),$3 FROM accounts WHERE id=$1 ON CONFLICT DO NOTHING',[rows[0].id,rows[0].queued_at,rows.length<size]);
  }
}
export async function tickTurns(db:PGlite){
  await db.transaction(async tx=>{await expirePoints(tx);await expireStock(tx);await fillQueues(tx);});
  // Filter in SQL so a sleeping/local client never has to poll to keep its room moving.
  const due=await db.query<{id:string}>(`SELECT r.id FROM rooms r
    WHERE r.game->>'phase'<>'done' AND r.deadline<=now()+make_interval(secs=>COALESCE((r.terms->>'turnSeconds')::int,15))-($1::int*interval '1 millisecond')
    AND ((r.game->>'phase'='play' AND coalesce((r.game->>'forcedPass')::boolean,true)) OR
    (r.deadline<=now()+make_interval(secs=>COALESCE((r.terms->>'turnSeconds')::int,15))-($2::int*interval '1 millisecond') AND
    (r.deadline<=now() OR r.seats->>((r.game->>'turn')::int) LIKE 'bot%'
    OR r.game->'auto' @> jsonb_build_array((r.game->>'turn')::int)
    OR EXISTS (SELECT 1 FROM accounts a WHERE (a.trustroom=r.id OR a.seen<=now()-interval '30 seconds') AND a.id=r.seats->>((r.game->>'turn')::int)))
    )) ORDER BY r.deadline LIMIT 128`,[PASS_MS,THINK_MS]);
  for(const {id} of due.rows){
    if(await db.transaction(async tx=>{const r=await room(tx,id);return r&&await tickRoom(tx,r);}))notifyRoom(id);
  }
}

async function apply(tx: Transaction, u: Account, cmd: Command, key: string,context:AdContext) {
  if(cmd.kind==='fortune'){await drawFortune(tx,u.id,cmd.revision);return;}
  if(cmd.kind==='claimMail'){await claimMail(tx,u.id,cmd.mail);return;}
  if(cmd.kind==='profile'){await saveProfile(tx,u.id,cmd);return;}
  const r = u.room ? await room(tx,u.room) : null;
  if(cmd.kind==='lossWaiver'){
    if(!r||r.id!==cmd.room||r.practice||r.terms?.social||r.game.phase!=='done'||!r.seats.includes(u.id))throw Error('只能在本局输牌结算时使用');
    await reimburseLoss(tx,u.id,r.id);return;
  }
  if(cmd.kind==='away'){
    if(r&&r.id===cmd.room&&r.game.phase!=='done')await tx.query('UPDATE accounts SET away=true,seen=clock_timestamp() WHERE id=$1 AND NOT away',[u.id]);
    return;
  }
  if(cmd.kind==='trustee'){
    if(!r||r.id!==cmd.room||r.game.phase==='done'||typeof cmd.enabled!=='boolean')throw Error('牌桌已更新');
    await tx.query('UPDATE accounts SET trustroom=$1 WHERE id=$2',[cmd.enabled?r.id:null,u.id]);
    const slot=r.seats.indexOf(u.id),since=r.game.trustSince??={};
    if(cmd.enabled)since[slot]??=Date.now();
    else{delete since[slot];delete r.missed[slot];}
    await tx.query('UPDATE rooms SET missed=$1,game=$2 WHERE id=$3',[JSON.stringify(r.missed),JSON.stringify(r.game),r.id]);
    return;
  }
  if(cmd.kind==='equip'){await equipItem(tx,u.id,cmd.sku,cmd.wear);return;}
  if(cmd.kind==='buy'){if(cmd.currency==='coins'&&r&&r.game.phase!=='done'&&!r.practice)throw Error('请先完成本局');await buy(tx,u.id,cmd.sku,key,cmd.currency,cmd.quote);return;}
  if(cmd.kind==='makeup'){await makeup(tx,u.id,cmd.day,cmd.useCard);return;}
  if(cmd.kind==='phrase'){
    if(!r||r.id!==cmd.room||r.game.phase==='done'||!findTeaPhrase((r.game as unknown as Regional).variant||'斗地主',cmd.cue))throw Error('快捷语不可用');
    const at=Date.now(),event={cue:cmd.cue,seq:key,seat:r.seats.indexOf(u.id),at};
    const prior=r.phrase?.recent??(r.phrase?[r.phrase]:[]);
    const recent=[...prior.filter(p=>p.at>at-3000).slice(-31),event];
    await tx.query('UPDATE rooms SET phrase=$1 WHERE id=$2',[JSON.stringify({...event,recent}),r.id]);return;
  }
  if(cmd.kind==='audio'){
    if(typeof cmd.music!=='boolean'||typeof cmd.sound!=='boolean'||(cmd.voice!==undefined&&typeof cmd.voice!=='boolean'))throw Error('设置无效');
    const levels=cmd.levels===undefined?null:JSON.stringify(readLevels(cmd.levels));
    await tx.query('UPDATE accounts SET music=$1,sound=$2,voice=COALESCE($4,voice),audio_levels=COALESCE($5::jsonb,audio_levels) WHERE id=$3',[cmd.music,cmd.sound,u.id,cmd.voice??null,levels]);return;
  }
  if(cmd.kind==='move'){
    if(!r||r.id!==cmd.room||r.game.version!==cmd.version||r.game.phase==='done')throw Error('牌桌已更新');
    const seat=r.seats.indexOf(u.id),regional=r.game as unknown as Regional;
    if(r.deadline.getTime()<=Date.now()||regional.auto?.includes(seat)||
        (u as Account & {trustroom?:string}).trustroom===r.id)throw Error('回合已更新，请查看牌桌');
    await advance(tx,r,seat,cmd.action,'manual');return;
  }
  if(cmd.kind==='leave'){
    if(!r||cmd.room!==r.id||r.game.phase==='done')throw Error('牌桌已更新');
    const seat=r.seats.indexOf(u.id),left=r.game.auto??=[];
    if(seat<0||left.includes(seat))throw Error('已离开本局');
    left.push(seat);(r.game.trustSince??={})[seat]??=Date.now();
    const penalized=entryMode(r)!=='practice',points=Math.min(u.points,await exitPointCost(tx,r,u.id));
    await tx.query(`UPDATE accounts SET room=null,trustroom=null,away=false,waiting=false,points=points-$2,
      cooldown=CASE WHEN $3 THEN now()+interval '5 minutes' ELSE cooldown END WHERE id=$1`,[u.id,points,penalized]);
    if(penalized)await tx.query("INSERT INTO ledger(actor,kind,ref,coins,points) VALUES($1,'leave',$2,0,$3)",[u.id,r.id,-points]);
    // The original seat and its cards remain in the room until the regular settlement.
    await tx.query('UPDATE rooms SET game=$1 WHERE id=$2',[JSON.stringify(r.game),r.id]);
    return;
  }
  if (r && r.game.phase !== 'done') throw Error('请先完成本局');
  const p=await economyFor(tx,u.channel);
  if(u.cooldown&&u.cooldown.getTime()>Date.now()&&(cmd.kind==='match'||cmd.kind==='host'||cmd.kind==='join'||cmd.kind==='regional'&&!cmd.practice))throw Error('真人场退出冷却中');
  if(cmd.kind==='exchange'){await exchange(tx,u.id,cmd.coins,key,p);return;}
  if(cmd.kind==='adFree'){await buy(tx,u.id,'ad-free',key,'coins');return;}
  if(cmd.kind==='adPass'){
    if((await library(tx)).adMode==='extra')throw Error('免上限券需要看完视频后使用');
    await consumeItem(tx,u.id,'ad-pass');await credit(tx,u.id,'ad','coupon:'+key);return;}
  if(cmd.kind==='adSkip'){if(!(await perksFor(tx,u.id,p)).adFreeRemaining)throw Error('今日免广告领取次数已用完');await credit(tx,u.id,'ad','skip:'+key);return;}
  if(cmd.kind==='adStart'){await adStarted(tx,u.id,u.channel,cmd.view??key,context);return;}
  if(cmd.kind==='ad'){
    if(!cmd.view&&!(await tx.query("SELECT 1 FROM ad_views WHERE actor=$1 AND finished IS NULL AND started>=now()-interval '1 hour'",[u.id])).rows.length)throw Error('请先观看补给视频');
    await adFinished(tx,u.id,cmd.view);
  }
  if(cmd.kind==='ad'){await credit(tx,u.id,'ad','video:'+key);return;}
  if(cmd.kind==='coupon')throw Error('积分可兑换场次券');
  if(cmd.kind==='host'||cmd.kind==='join'||cmd.kind==='dismiss'){await friend(tx,u.id,cmd,p.tiers[0],p.premiumRoomCost);return;}
  if((await currentInvite(tx,u.id))&&['practice','regional','match'].includes(cmd.kind))throw Error('请先退出当前约局');
  if(cmd.kind==='regional'){
    const tier=cmd.practice?0:cmd.tier??0,level=stake(p.tiers,tier);
    await arrange(tx,u.id,cmd.variant,cmd.practice===true,level,cmd.useTicket===true,tier);return;
  }
  if(cmd.kind==='teamticket'||cmd.kind==='shortticket'){await buy(tx,u.id,cmd.kind,key);return;}
  if(cmd.kind==='signin'){await signToday(tx,u.id);return;}
  if(cmd.kind==='gift'){await reward(tx,u.id);return;}
  if (cmd.kind === 'practice') { await start(tx,[u],true,p.tiers[0],0); return; }
  if (cmd.kind === 'cancel') { await tx.query('UPDATE accounts SET waiting=false WHERE id=$1',[u.id]); return; }
  if (cmd.kind !== 'match') throw Error('未知操作');
  const tier=cmd.tier??0,level=stake(p.tiers,tier);
  if (u.spendable < level.minimum) throw Error('请先补给');
  if(cmd.useTicket && !u.shorttickets && !(tier===2&&(await tx.query("SELECT 1 FROM inventory WHERE actor=$1 AND sku='high-ticket' AND qty>0",[u.id])).rows.length))throw Error('短局场次券不足');
  const queued=u as Account & {queue:string;tier:number};
  if (u.waiting && queued.queue==='斗地主' && queued.tier===tier) return;
  await tx.query("UPDATE accounts SET queue='斗地主',useticket=$2,tier=$3,waiting=true,room=null,queued_at=now() WHERE id=$1",[u.id,cmd.useTicket===true,tier]);
  const { rows } = await tx.query<Account>("SELECT *,coins-room_commitment(id) spendable FROM accounts WHERE queue='斗地主' AND waiting AND coins-room_commitment(id) >= $1 AND tier=$2 AND channel=$3 ORDER BY queued_at,id LIMIT 3 FOR UPDATE",[level.minimum,tier,u.channel]);
  if (rows.length === 3) await start(tx,rows,false,level,tier);
}

export async function command(db: PGlite, id: string, key: string, cmd: Command,context:AdContext={},access?:string) {
  if (!cmd || typeof cmd !== 'object' || typeof cmd.kind !== 'string') throw Error('无效操作');
  if(process.env.OPS_CENTRAL==='1'){
    if(cmd.kind==='gift')throw Error('充值暂未开放');
    if(cmd.kind==='ad'||cmd.kind==='adStart')throw Error('视频补给暂未开放');
  }
  if (typeof key !== 'string' || !key.trim() || key.length > 100) throw Error('缺少操作编号');
  const view=await db.transaction(async tx => {
    if(access!==undefined)await requireCurrentSession(tx,id,access);
    await expirePoints(tx,id);await expireStock(tx,['match','regional','join'].includes(cmd.kind)?undefined:id);
    const u = await account(tx,id);
    if((u as Account & {needs_region:boolean}).needs_region&&!publicProfile(u).configured&&['match','practice','regional','host','join'].includes(cmd.kind))throw Error('请先选择所在地区');
    let trial=false;
    if(u.ageprofile==='unverified' && process.env.NODE_ENV!=='production'&&process.env.OPS_CENTRAL!=='1'){
      if(cmd.kind==='regional'||cmd.kind==='match')trial=(cmd.tier??0)===0;
      else if(['move','phrase','trustee','away','leave'].includes(cmd.kind)&&u.room){
        const current=await room(tx,u.room);
        trial=!!current&&(current.practice||(!current.terms?.social&&current.terms?.base===BASE));
      }else trial=cmd.kind==='practice';
    }
    checkAccess(u.ageprofile,cmd.kind,undefined,undefined,trial);
    if(['teen','child'].includes(u.ageprofile)&&['regional','practice','match','move','join','host','gift'].includes(cmd.kind)){
      const {rows:[policy]}=await tx.query<{days:number[];teen_limit:number}>('SELECT days,teen_limit FROM play_policy WHERE id=1');
      const day=new Date(Date.now()+8*3600000).getUTCDay();
      if(!policy.days.includes(day)||cmd.kind==='gift'&&policy.teen_limit<6)throw Error('当前不符合青少年保护规则');
    }
    let recorded:object=cmd;
    if((cmd.kind==='host'||cmd.kind==='join')&&typeof cmd.password==='string'){
      if(cmd.password.length>32)throw Error('房间密码过长');
      const {password,...publicFields}=cmd;
      recorded={...publicFields,passwordDigest:scryptSync(password,id+key,32).toString('hex')};
    }
    const saved = await tx.query<{same:boolean; receipt:Awaited<ReturnType<typeof snapshot>> | null}>('SELECT command=$3::jsonb AS same,receipt FROM operations WHERE actor=$1 AND key=$2',[id,key,JSON.stringify(recorded)]);
    if (saved.rows.length) {
      if (!saved.rows[0].same) throw Error('操作编号冲突');
      return saved.rows[0].receipt ?? await snapshot(tx,id);
    }
    if(cmd.kind!=='away')await tx.query('UPDATE accounts SET seen=now(),away=false WHERE id=$1',[id]);
    let obtained;
    if(cmd.kind==='useItem'){
      if(u.waiting||u.room&&(await room(tx,u.room))?.game.phase!=='done')throw Error('请先回到大厅');
      obtained=await useStock(tx,id,key,cmd);
    }else await apply(tx,u,cmd,key,context);
    if(u.spendable<u.coins&&['exchange','buy','adFree','host'].includes(cmd.kind)){
      const remaining=await tx.query('SELECT 1 FROM accounts WHERE id=$1 AND coins<room_commitment(id)',[id]);
      if(remaining.rows.length)throw Error('部分元宝待上局结算，当前可用 '+u.spendable+' 元宝');
    }
    const view = {...await snapshot(tx,id),...(obtained?{obtained}:{})};
    const keepReceipt = cmd.kind === 'useItem' || cmd.kind === 'ad' || cmd.kind === 'coupon' || cmd.kind === 'leave' || cmd.kind!=='equip' && view.table?.phase === 'done';
    await tx.query('INSERT INTO operations(actor,key,command,receipt) VALUES($1,$2,$3,$4)',
      [id,key,JSON.stringify(recorded),keepReceipt ? JSON.stringify(view) : null]);
    return view;
  });
  if(view.table)notifyRoom(view.table.id);
  else if(cmd.kind==='leave')notifyRoom(cmd.room);
  return view;
}

function mustPass(g:Game|Regional){
  if(g.phase!=='play'||!g.lastCards.length)return false;
  if('variant' in g){
    if(!['跑得快','保皇','够级'].includes(g.variant)||!g.pattern||g.appoint||g.declare||g.pendingTribute?.length)return false;
    return regionalHints(g).every(action=>action.kind==='pass');
  }
  return !!g.last&&!cardHints(g.hands[g.turn],g.last).length;
}

const hintCache=new Map<string,(Move|RegionalAction)[]>();
function suggestions(r:Room,seat:number){
  const game=r.game;
  if(game.phase==='done'||game.turn!==seat)return [];
  const key=r.id+':'+game.version;
  const cached=hintCache.get(key);if(cached)return cached;
  let options:(Move|RegionalAction)[];
  if('variant' in game)options=regionalHints(game as unknown as Regional);
  else if(game.phase==='play'){
    options=cardHints(game.hands[seat],game.last).map(cards=>({kind:'play',cards}));
    if(!options.length)options=[{kind:'pass'}];
  }else options=[practiceMove(game)];
  if(hintCache.size>=128)hintCache.delete(hintCache.keys().next().value!);
  hintCache.set(key,options);return options;
}

async function snapshot(tx: Transaction,id: string) {
  await expirePoints(tx,id);await expireStock(tx,id);
  const u = await account(tx,id);
  const r = u.room ? await room(tx,u.room) : null;
  const invite=await currentInvite(tx,id);
  const {rows:[tasks]}=await tx.query<{played:number;firstwin:boolean}>(`SELECT count(*) FILTER(WHERE kind='settle' AND day=(now() AT TIME ZONE 'Asia/Shanghai')::date)::int played,
    coalesce(bool_or(kind='first-win'),false) firstwin FROM ledger WHERE actor=$1`,[id]);
  const {rows:history}=await playerHistory(tx,id,0,4);
  const played=await tx.query<{variant:string;n:number}>("SELECT COALESCE(game->>'variant','斗地主') variant,count(*)::int n FROM rooms GROUP BY 1");
  const profile={...publicProfile(u),localPreview:process.env.NODE_ENV!=='production'&&process.env.OPS_CENTRAL!=='1',phone:(u as Account & {phone?:string}).phone||''};
  const fillAt=u.waiting&&u.queued_at?u.queued_at.getTime()+4000:null;
  const preferred=await preferences(tx,id);
  const mail=await inbox(tx,id,u.channel);
  const signin=await checkInView(tx,id),expiringPoints=await pointWarning(tx,id);
  const channel=await channelSettings(tx,u.channel),economy={...await economyFor(tx,u.channel),mockSeconds:channel.mock_seconds,adEnabled:process.env.OPS_CENTRAL!=='1'&&channel.ad_enabled},tiers=economy.tiers,perks=await perksFor(tx,id,economy);
  const bag=await tx.query<{sku:string;qty:number}>('SELECT sku,qty FROM inventory WHERE actor=$1 AND qty>0',[id]);
  const outfits=await outfitsFor(tx,r?.seats??[id]);
  const venue=await venueConfig(tx),fortune=await fortuneView(tx,id,venue);
  const goods=catalogFor(venue,economy).filter(item=>item.enabled||item.group==='外观'&&bag.rows.some(b=>b.sku===item.sku));
  const materials=await readMaterials(tx);
  const {blockedWords:_,...publicItems}=await library(tx);
  const stock=await inventory(tx,id,{...publicItems,blockedWords:[]});
  const swap=!!(await tx.query('SELECT 1 FROM hand_swap WHERE actor=$1',[id])).rows.length;
  const counts=await tx.query<{tier:number;n:number}>(`SELECT coalesce((r.terms->>'tier')::int,a.tier) tier,count(*)::int n FROM accounts a
    LEFT JOIN rooms r ON r.id=a.room AND r.finished IS NULL AND NOT r.practice WHERE a.channel=$1 AND a.seen>now()-interval '45 seconds'
    AND (a.waiting OR r.id IS NOT NULL) AND NOT a.away GROUP BY 1`,[u.channel]);
  const daily=await tx.query<{n:number}>("SELECT count(*)::int n FROM ledger WHERE actor=$1 AND kind='ad' AND day=(now() AT TIME ZONE 'Asia/Shanghai')::date",[id]);
  const wallet = {inventory:publicItems,stock,swap,adCount:daily.rows[0].n,adLimit:channel.ad_limit,online:tiers.map((_,i)=>counts.rows.find(c=>c.tier===i)?.n??0),materials,fortune,committedCoins:Math.max(0,u.coins-u.spendable),equipped:outfits.get(id)??{},cooldownUntil:u.cooldown&&u.cooldown.getTime()>Date.now()?u.cooldown.getTime():null,...preferred,economy,perks,signin,expiringPoints,mail,mailbox:await mailboxState(tx,id),profile,goods,fillAt,bag:Object.fromEntries(bag.rows.map(v=>[v.sku,v.qty])),popularity:Object.fromEntries(played.rows.map(v=>[v.variant,v.n])),invite,history,tasks,tiers,trusted:!!u.room && (u as Account & {trustroom:string|null}).trustroom===u.room,coins:u.coins,points:u.points,waiting:u.waiting,base:tiers[0].base,shorttickets:u.shorttickets,teamtickets:u.teamtickets,music:u.music,sound:u.sound,voice:u.voice??u.sound,levels:readLevels(u.audio_levels??undefined)};
  if (!r) return { ...wallet, table:null };
  const seat = r.seats.indexOf(id), g = r.game;
  const turnDeadline=g.phase==='done'?null:r.deadline.getTime();
  const members=await tx.query<Account & {away:boolean;seen:Date;trustroom:string|null}>('SELECT * FROM accounts WHERE id=ANY($1::text[])',[r.seats]);
  const people=new Map(members.rows.map(member=>[member.id,member]));
  const serverNow=Date.now();
  const seats=r.seats.map((member,i)=>{
    const human=people.get(member),bot=member.startsWith('bot');
    const {name,avatar,gender}=human?publicProfile(human):botProfile(r.id,i);
    const left=g.auto?.includes(i)??false;
    const offline=!left&&!!human&&(human.away||serverNow-human.seen.getTime()>=6000);
    return {name,gender,avatar,equipped:outfits.get(member)??{},bot,offline,left,trusted:left||human?.trustroom===r.id||!!human&&serverNow-human.seen.getTime()>=30000};
  });
  const hints=suggestions(r,seat),hint=hints[0]??null;
  const outfitKey=materials.version+';'+seats.map(({equipped:e})=>[e.frame,e.back,e.bubble,e.effect,e.board].join(':')).join('|');
  const benefits=g.phase==='done'?await settlementPerks(tx,id,r.id):null;
  const deadline=trustDeadline(g.trustSince?.[seat],people.get(id)?.seen,r.terms,serverNow);
  const tier=r.terms?.tier??0,base=r.terms?.base??tiers[tier]?.base??BASE;
  const fee=r.terms?.charged?.[seat]??(await tx.query<{fee:number}>("SELECT COALESCE(-SUM(coins),0)::int fee FROM ledger WHERE actor=$1 AND ref=$2 AND kind='admit'",[id,r.id])).rows[0].fee;
  const common={tier,tierName:r.terms?.tierName??tiers[tier]?.name,base,minimum:r.terms?.minimum??base,fee,perks:benefits,outfitKey,forcedPass:g.turn===seat&&g.forcedPass===true,trustDeadline:deadline,
    trustWinPercent:r.terms?.trustWinPercent??defaultEconomy.trustWinPercent,entryMode:entryMode(r),exitPointCost:Math.min(u.points,await exitPointCost(tx,r,id)),seats,hint,hints,turnSeconds:r.terms?.turnSeconds??15,turnDeadline,serverNow,events:r.events||[]};
  if('variant' in g){const view=regionalView(g as unknown as Regional,seat,hints as RegionalAction[]);
    return {...wallet,table:{...view,...common,phrase:r.phrase,social:r.terms?.social===true,id:r.id,practice:r.practice,result:r.result}};
  }
  return { ...wallet,table:{id:r.id,...common,ops:landlordOps(g,seat),lastPattern:g.last,leader:g.leader,phrase:r.phrase,playedVersion:g.playedVersion??0,special:g.drumVersion?'drum':null,specialVersion:g.drumVersion??null,seat,practice:r.practice,hand:g.hands[seat],counts:g.hands.map(h=>h.length),
    lastSeat:g.lastSeat??(g.playedVersion?g.leader:null),phase:g.phase,turn:g.turn,landlord:g.landlord,bid:g.bid,multiplier:g.multiplier,version:g.version,
    last:g.lastCards,canPass:!!g.last,kitty:g.phase==='bid'?[]:g.kitty,winner:g.winner,result:r.result} };
}

export async function state(db: PGlite,id: string,resume=true) {
  let changed=false;
  const view=await db.transaction(async tx=>{
    const before=await account(tx,id) as Account & {seen:Date;away:boolean};
    changed=resume&&before.away||!before.away&&Date.now()-before.seen.getTime()>=6000;
    await observeActive(tx,id);
    await tx.query('UPDATE accounts SET seen=CASE WHEN $2 OR NOT away THEN now() ELSE seen END,away=CASE WHEN $2 THEN false ELSE away END WHERE id=$1',[id,resume]);
    await expireInvites(tx);await expireStock(tx);await fillQueues(tx,id);
    const u=await account(tx,id);
    if(u.room){
      const r=await room(tx,u.room);
      if(r&&await tickRoom(tx,r))changed=true;
    }
    return snapshot(tx,id);
  });
  if(changed&&view.table)notifyRoom(view.table.id);return view;
}

export async function watchState(db:PGlite,id:string,query:URLSearchParams){
  const claimed=query.get('room')??'';
  if(!/^[a-f0-9-]{36}$/i.test(claimed))return state(db,id);
  const watch=listenRoom(claimed),receivedAt=Date.now();
  function timed<T extends {table:null|{serverNow:number}}>(view:T){
    if(view.table)Object.assign(view.table,{serverReceived:receivedAt});
    return view;
  }
  try{
    const initial=await state(db,id,false),table=initial.table;
    if(!table||table.id!==claimed||table.phase==='done'||String(table.version)!==query.get('version'))return timed(initial);
    const flags=table.seats.map(s=>s.offline?'2':s.trusted?'1':'0').join('');
    if(query.has('outfit')&&table.outfitKey!==query.get('outfit'))return timed(initial);
    if(flags!==query.get('presence')||(table.phrase?.seq??'')!==(query.get('phrase')??''))return timed(initial);
    await watch.promise;
    return timed(await db.transaction(tx=>snapshot(tx,id)));
  }finally{watch.close();}
}
