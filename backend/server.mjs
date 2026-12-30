import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, createHash, timingSafeEqual, scrypt, randomInt } from 'node:crypto';
import { readFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { dirname, resolve, extname } from 'node:path';
import { promisify } from 'node:util';
import { Abliner, verifyWebhook, PACKS } from './abliner.mjs';
import { ArenaMailer } from './mailer.mjs';
import { ARCADE_DISTANCE, buildGates, newCar, acceptControls, stepArcade, carView } from './arcade-drive.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC = resolve(ROOT, 'public');
const MODE = {
  racing: { name: 'Speed Racing', min: 4, max: 8, fee: 10, distance: 350, duration: 75_000 },
  boxing: { name: 'Mind Boxing', min: 2, max: 2, fee: 10, duration: 170_000 },
  sprint: { name: 'Sprint Battle', min: 4, max: 8, fee: 10, distance: 200, duration: 70_000 },
};
const SYMBOLS = ['△','○','□','◇','✦'];
const PATTERN = ['L','R','L','R','R','L','R','L'];
const ITEMS = {
  'ember': {id:'ember', name:'Ember Red',price:40,color:'#ef4655'},
  'ocean': {id:'ocean', name:'Ocean Blue',price:40,color:'#319df4'},
  'gold': {id:'gold', name:'Champion Gold',price:80,color:'#f3bd47'},
};
const derive=promisify(scrypt);
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const normalizedEmail=v=>typeof v==='string'?v.trim().toLowerCase():'';
const passwordValid=v=>typeof v==='string'&&v.length>=12&&v.length<=128;
const hashPassword=async v=>{const salt=randomBytes(16).toString('hex');return salt+':'+(await derive(v,salt,64)).toString('hex')};
const passwordMatches=async(v,stored)=>{const [salt,digest]=(stored||'00000000000000000000000000000000:').split(':');return equal((await derive(v,salt,64)).toString('hex'),digest)};
const sha = t => createHash('sha256').update(t).digest('hex');
const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
// Legacy Unity clients may turn an explicit null into an inline Room instance.
// Keep all web/API consumers on the original null contract. This is presentation only.
const unityClient=req=>/^UnityPlayer\//i.test(req.headers['user-agent']||'');
const json = (res,status,data) => {
 if(data?.room===null&&unityClient(res.req))data={...data,room:undefined};
 if (!res.writableEnded) {res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));} };
const fail = (status,message) => Object.assign(new Error(message),{status});
// Bounded live pagination. SQL statements are constants; only validated integers are bound.
function adminPage(url,defaultLimit){
 const one=(key,fallback,max,min=0)=>{
  const values=url.searchParams.getAll(key);
  if(values.length===0)return fallback;
  if(values.length!==1||!/^\d{1,6}$/.test(values[0]))throw fail(400,'Invalid pagination.');
  const value=Number(values[0]);
  if(!Number.isSafeInteger(value)||value<min||value>max)throw fail(400,'Invalid pagination.');
  return value;
 };
 return {offset:one('offset',0,100000),limit:one('limit',defaultLimit,200,1)};
}
function paginated(db,url,defaultLimit,sql,key){
 const page=adminPage(url,defaultLimit);
 const rows=db.prepare(sql+' LIMIT ? OFFSET ?').all(page.limit+1,page.offset);
 return {[key]:rows.slice(0,page.limit),page:{...page,hasNext:rows.length>page.limit}};
}

const tokenFrom = req => /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'')?.[1] || /(?:^|;\s*)arena_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'')?.[1];
const publicUser = u => ({id:u.id,name:u.name,coins:u.coins,xp:u.xp,lp:u.lp,skin:u.skin,league:u.lp>=1000?'Diamond':u.lp>=500?'Gold':u.lp>=150?'Silver':'Bronze'});
const MIME = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};

export function createArena({ dbPath=process.env.ARENA_DB||resolve(ROOT,'data/arena.sqlite'), fast=false, clock=Date.now, adminEmail=process.env.ARENA_ADMIN_EMAIL, adminInvite=process.env.ARENA_ADMIN_INVITE, registrationMode=process.env.ARENA_REGISTRATION_MODE||'open', mailer=new ArenaMailer(), payments=new Abliner(), arcadeEnabled=process.env.ARENA_ARCADE_V2_ENABLED==='1', privateRoomsEnabled=process.env.ARENA_PRIVATE_ROOMS_ENABLED==='1', monthlyRanksEnabled=process.env.ARENA_MONTHLY_RANKS_ENABLED==='1' }={}) {
  if(!['open','invite','verified'].includes(registrationMode))throw Error('Invalid registration mode.');
  if(registrationMode==='verified'&&!mailer.enabled)throw Error('Verified registration requires a configured transactional email provider.');
  if(dbPath!==':memory:') mkdirSync(dirname(dbPath),{recursive:true});
  const db=new DatabaseSync(dbPath);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT NOT NULL,coins INTEGER NOT NULL CHECK(coins>=0),xp INTEGER NOT NULL DEFAULT 0,lp INTEGER NOT NULL DEFAULT 0,skin TEXT NOT NULL DEFAULT 'default',created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS league_events(id TEXT PRIMARY KEY,title TEXT NOT NULL,mode TEXT NOT NULL,opens INTEGER NOT NULL,closes INTEGER NOT NULL,created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS credentials(user_id TEXT PRIMARY KEY REFERENCES users(id),email TEXT UNIQUE NOT NULL,password TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('player','admin')));
    CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),amount INTEGER NOT NULL,coins INTEGER NOT NULL,currency TEXT NOT NULL,provider_id TEXT UNIQUE,status TEXT NOT NULL,created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS help_tickets(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,topic TEXT NOT NULL,order_id TEXT,status TEXT NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS help_owner ON help_tickets(user_id,status,created);
    CREATE TABLE IF NOT EXISTS webhook_events(id TEXT PRIMARY KEY,created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS ledger(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),delta INTEGER NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY,mode TEXT NOT NULL,status TEXT NOT NULL,created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS entries(match_id TEXT NOT NULL REFERENCES matches(id),user_id TEXT NOT NULL REFERENCES users(id),fee INTEGER NOT NULL,rank INTEGER,reward INTEGER,PRIMARY KEY(match_id,user_id));
    CREATE TABLE IF NOT EXISTS match_events(match_id TEXT PRIMARY KEY REFERENCES matches(id),event_id TEXT NOT NULL REFERENCES league_events(id));
    CREATE TABLE IF NOT EXISTS inventory(user_id TEXT NOT NULL REFERENCES users(id),item_id TEXT NOT NULL,PRIMARY KEY(user_id,item_id));
    CREATE TABLE IF NOT EXISTS email_verified(user_id TEXT PRIMARY KEY REFERENCES users(id),verified INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS pending_registration(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,password TEXT NOT NULL,hash TEXT NOT NULL,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS recovery_codes(user_id TEXT NOT NULL REFERENCES users(id),kind TEXT NOT NULL CHECK(kind IN ('offline','email')),hash TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(user_id,kind));
    CREATE TABLE IF NOT EXISTS deletion_requests(user_id TEXT PRIMARY KEY REFERENCES users(id),created INTEGER NOT NULL,status TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS friendly_events(event_id TEXT PRIMARY KEY REFERENCES league_events(id));
    CREATE TABLE IF NOT EXISTS event_points(match_id TEXT NOT NULL REFERENCES matches(id),user_id TEXT NOT NULL REFERENCES users(id),points INTEGER NOT NULL,PRIMARY KEY(match_id,user_id));
    CREATE TABLE IF NOT EXISTS access_invites(hash TEXT PRIMARY KEY,email TEXT NOT NULL,issuer TEXT NOT NULL REFERENCES users(id),created INTEGER NOT NULL,expires INTEGER NOT NULL,redeemed INTEGER,recipient TEXT REFERENCES users(id));
    CREATE INDEX IF NOT EXISTS idx_invites_email ON access_invites(email,expires);
    CREATE TABLE IF NOT EXISTS match_points(match_id TEXT NOT NULL REFERENCES matches(id),user_id TEXT NOT NULL REFERENCES users(id),lp INTEGER NOT NULL CHECK(lp>=0),PRIMARY KEY(match_id,user_id));
    CREATE TABLE IF NOT EXISTS moderation(user_id TEXT PRIMARY KEY REFERENCES users(id),reason TEXT NOT NULL,changed INTEGER NOT NULL,actor TEXT NOT NULL REFERENCES users(id));
    CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY,actor TEXT NOT NULL REFERENCES users(id),action TEXT NOT NULL,target TEXT NOT NULL,detail TEXT NOT NULL,created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS idx_audit_time ON audit(created DESC);
    CREATE INDEX IF NOT EXISTS idx_users_rank ON users(lp DESC,xp DESC);
    CREATE TABLE IF NOT EXISTS operation_counts(minute INTEGER NOT NULL,kind TEXT NOT NULL,code INTEGER NOT NULL,n INTEGER NOT NULL,PRIMARY KEY(minute,kind,code));
    CREATE INDEX IF NOT EXISTS idx_match_created ON matches(created);
    CREATE INDEX IF NOT EXISTS idx_entries_user ON entries(user_id,match_id);
    CREATE INDEX IF NOT EXISTS idx_orders_user_status ON orders(user_id,status);
    CREATE INDEX IF NOT EXISTS idx_events_dates ON league_events(closes,opens);
    CREATE INDEX IF NOT EXISTS idx_sessions_expire ON sessions(expires);
  `);
  function transact(fn){db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}}
  // Fixed categories only. Never store request input, identifiers or URLs.
  const bump=db.prepare('INSERT INTO operation_counts VALUES(?,?,?,?) ON CONFLICT(minute,kind,code) DO UPDATE SET n=n+excluded.n');
  function countOperation(kind,code,n=1){
    if(!n)return;
    try{bump.run(Math.floor(clock()/60000),kind,code,n)}
    catch{console.error('Arena counter unavailable')}
  }
  const getUser=id=>db.prepare('SELECT * FROM users WHERE id=?').get(id);
  const suspended=id=>!!db.prepare('SELECT 1 FROM moderation WHERE user_id=? UNION SELECT 1 FROM deletion_requests WHERE user_id=?').get(id,id);
  function audit(actor,action,target,detail){db.prepare('INSERT INTO audit VALUES(?,?,?,?,?,?)').run(randomUUID(),actor,action,target,detail,clock())}
  function credit(id,delta,key,reason){
    if(db.prepare('SELECT 1 FROM ledger WHERE id=?').get(key)) return false;
    const changed=db.prepare('UPDATE users SET coins=coins+? WHERE id=? AND coins+?>=0').run(delta,id,delta).changes;
    if(!changed)throw fail(409,'Coins hazitoshi.');
    db.prepare('INSERT INTO ledger VALUES(?,?,?,?,?)').run(key,id,delta,reason,clock());return true;
  }
  // Refund unfinished matches after an interrupted server process.
  transact(()=>{for(const e of db.prepare("SELECT e.* FROM entries e JOIN matches m ON m.id=e.match_id WHERE m.status='active'").all())if(e.fee)credit(e.user_id,e.fee,'refund:'+e.match_id+':'+e.user_id,'Server interruption refund');db.prepare("UPDATE matches SET status='cancelled' WHERE status='active'").run()});
  const rooms=new Map(), membership=new Map(), connections=new Map(), rate=new Map(), queueNotices=new Map();
  const noticeLifetime=5*60_000,privateLifetime=10*60_000;
  const waiting=r=>['waiting','countdown'].includes(r.status);
  function closePrivate(r,reason,now){
    if(!r.privateRoom||!waiting(r))return;
    for(const id of [...r.players.keys()])removeWaiting(r,id,reason,now);
    r.privateInvite=null;rooms.delete(r.id);
  }
  function privateValid(r,now){
    if(!r.privateRoom||!waiting(r))return true;
    if(now>=r.privateExpiresAt){closePrivate(r,'private_expired',now);return false}
    const host=r.players.get(r.privateHost);
    if(!host||now-host.lastSeen>20_000||!getUser(r.privateHost)||suspended(r.privateHost)){closePrivate(r,'private_closed',now);return false}
    return true;
  }
  function removeWaiting(r,id,reason,now){
    r.players.delete(id);if(membership.get(id)===r.id)membership.delete(id);
    queueNotices.set(id,{roomId:r.id,reason,at:now});
    if(r.status==='countdown'&&r.players.size<MODE[r.mode].min){r.status='waiting';r.startAt=null;}
  }
  const duration = n => fast?Math.max(150,n/35):n;
  function touch(id){const m=rooms.get(membership.get(id));const p=m?.players.get(id);const now=clock();if(!p)return;
    if(m.privateRoom&&waiting(m)&&!privateValid(m,now))return;
    if(waiting(m)&&now-p.lastSeen>20_000){removeWaiting(m,id,'idle',now);if(!m.players.size)rooms.delete(m.id);return;}
    if(m.status==='active'&&now-p.lastSeen>25_000)p.forfeit=true;
    p.lastSeen=now;
  }
  function player(id){let u=getUser(id);return {id,name:u.name,skin:u.skin,progress:0,finished:null,forfeit:false,focus:0,stamina:100,health:100,score:0,correct:0,wrong:0,lane:1,lastInput:0,lastStep:0,stepIndex:0,boostUntil:0,brakeUntil:0,defenseUntil:0,dodgeUntil:0,counterUntil:0,gateAnswered:-1,roundDefense:-1,lastSeen:clock(),inputIds:new Set(),actions:0}}
  function roomFor(id){return rooms.get(membership.get(id))}
  function newRoom(mode,eventId=null,ruleset='legacy',track=0){return {id:randomUUID(),mode,eventId,ruleset,track,arcade:ruleset==='arcade-v2'?{gates:buildGates(),elapsed:0,carry:0}:null,friendly:!!(eventId&&db.prepare('SELECT 1 FROM friendly_events WHERE event_id=?').get(eventId)),status:'waiting',players:new Map(),pattern:fast?[...PATTERN]:Array.from({length:8},()=>randomInt(2)?'L':'R'),startAt:null,started:null,endsAt:null,challengeIndex:0,challengeNext:0,challenge:null,round:1,phase:'fight',roundEnds:0,finishedAt:0,results:null}}
  function gate(r,now){
    const choices=[...SYMBOLS];for(let i=choices.length-1;i>0;i--){let j=randomInt(i+1);[choices[i],choices[j]]=[choices[j],choices[i]];}choices.length=3;
    r.challengeIndex++;r.challenge={id:r.challengeIndex,choices,target:choices[randomInt(choices.length)],expires:now+duration(3800)};
    r.challengeNext=now+duration(4800);
  }
  function join(id,mode,eventId=null,ruleset='legacy',track=0){
    if(ruleset==='arcade-v2'&&!arcadeEnabled)throw fail(503,'New online racing is not enabled.');
    if(!['legacy','arcade-v2'].includes(ruleset)||ruleset==='arcade-v2'&&(mode!=='racing'||eventId||![0,1].includes(track)))throw fail(400,'Unsupported ruleset or track.');
    if(ruleset==='legacy')track=0;
    if(eventId&&typeof eventId!=='string')throw fail(400,'Invalid league event.');
    if(eventId){const event=db.prepare('SELECT * FROM league_events WHERE id=?').get(eventId);if(!event||clock()<event.opens||clock()>=event.closes||event.mode!==mode)throw fail(409,'League event is not open.')}
    if(suspended(id))throw fail(403,'Account suspended.');
    const spec=typeof mode==='string'&&Object.hasOwn(MODE,mode)?MODE[mode]:null;if(!spec)throw fail(400,'Mchezo haupatikani.');
    const old=roomFor(id);
    if(old&&old.status!=='done'){if(!old.privateRoom&&old.mode===mode&&old.eventId===eventId&&old.ruleset===ruleset&&old.track===track)return old;throw fail(409,'Ondoka kwenye chumba cha sasa kwanza.')}
    if(old)membership.delete(id);
    if(!(eventId&&db.prepare('SELECT 1 FROM friendly_events WHERE event_id=?').get(eventId))&&getUser(id).coins<spec.fee)throw fail(409,'Coins hazitoshi. Chukua zawadi ya kila siku ikiwa inapatikana.');
    let r=[...rooms.values()].find(x=>!x.privateRoom&&x.mode===mode&&x.eventId===eventId&&x.ruleset===ruleset&&x.track===track&&['waiting','countdown'].includes(x.status)&&x.players.size<spec.max);
    if(!r){r=newRoom(mode,eventId,ruleset,track);rooms.set(r.id,r)}
    r.players.set(id,player(id));membership.set(id,r.id);queueNotices.delete(id);return r;
  }
  function privateFeature(){if(!privateRoomsEnabled)throw fail(503,'Private rooms are not enabled.')}
  function createPrivate(id,data){
    privateFeature();limited('private-create:'+id,6);
    const mode=data.mode,track=mode==='racing'?(data.track??0):0;
    if(typeof mode!=='string'||!Object.hasOwn(MODE,mode)||![0,1].includes(track))throw fail(400,'Unsupported private mode or track.');
    if(mode==='racing'&&!arcadeEnabled)throw fail(503,'New online racing is not enabled.');
    const old=roomFor(id);
    if(old&&old.status!=='done'){
      if(old.privateRoom&&old.privateHost===id&&waiting(old)&&old.mode===mode&&old.track===track&&privateValid(old,clock()))return old;
      throw fail(409,'Ondoka kwenye chumba cha sasa kwanza.');
    }
    if(old)membership.delete(id);
    const r=newRoom(mode,null,mode==='racing'?'arcade-v2':'legacy',track);
    r.privateRoom=true;r.privateHost=id;r.privateInvite=randomBytes(16).toString('hex');r.privateExpiresAt=clock()+privateLifetime;r.friendly=true;
    rooms.set(r.id,r);r.players.set(id,player(id));membership.set(id,r.id);queueNotices.delete(id);
    return r;
  }
  function joinPrivate(id,data){
    privateFeature();limited('private-join:'+id,12);
    const code=typeof data.code==='string'?data.code.trim().toLowerCase():'';
    if(!/^[a-f0-9]{32}$/.test(code))throw fail(404,'Private invitation unavailable.');
    const r=[...rooms.values()].find(x=>x.privateRoom&&x.privateInvite===code&&waiting(x));
    if(!r||!privateValid(r,clock()))throw fail(404,'Private invitation unavailable.');
    const old=roomFor(id);
    if(old&&old.id===r.id)return old;
    if(old&&old.status!=='done')throw fail(409,'Ondoka kwenye chumba cha sasa kwanza.');
    if(r.players.size>=MODE[r.mode].max)throw fail(409,'Private room is full.');
    if(old)membership.delete(id);
    r.players.set(id,player(id));membership.set(id,r.id);queueNotices.delete(id);return r;
  }
  function leave(id){
    const r=roomFor(id);if(!r)return;
    const p=r.players.get(id);
    if(r.status==='active'){p.forfeit=true;p.finished=null;return}
    if(r.privateRoom&&r.privateHost===id&&waiting(r)){closePrivate(r,'private_closed',clock());queueNotices.delete(id);return}
    r.players.delete(id);membership.delete(id);queueNotices.delete(id);
    if(r.players.size===0&&r.status!=='done')rooms.delete(r.id);
  }
  function start(r,now){
    const spec=MODE[r.mode],fee=r.friendly?0:spec.fee;
    for(const [id,p] of r.players){const u=getUser(id);if(!u||suspended(id))removeWaiting(r,id,'unavailable',now);else if(now-p.lastSeen>20_000)removeWaiting(r,id,'idle',now);else if(u.coins<fee)removeWaiting(r,id,'balance',now)}
    if(r.privateRoom&&!privateValid(r,now))return;
    if(r.players.size<spec.min){r.status='waiting';r.startAt=null;return}
    transact(()=>{db.prepare("INSERT INTO matches VALUES(?,?,?,?)").run(r.id,r.mode,'active',now);if(r.eventId)db.prepare('INSERT INTO match_events VALUES(?,?)').run(r.id,r.eventId);
      for(const id of r.players.keys()){if(fee)credit(id,-fee,'entry:'+r.id+':'+id,'Match entry');db.prepare('INSERT INTO entries(match_id,user_id,fee) VALUES(?,?,?)').run(r.id,id,fee)}});
    r.status='active';if(r.privateRoom)r.privateInvite=null;r.started=now;r.endsAt=now+duration(r.arcade?95_000:spec.duration);r.roundEnds=now+duration(45_000);if(r.arcade){let i=0;for(const p of r.players.values())p.car=newCar(i++,r.players.size)}else if(r.mode==='racing')gate(r,now);
  }
  function finish(r,now){
    if(r.status!=='active')return;
    let ps=[...r.players.values()];
    const eligible=p=>!p.forfeit&&(r.mode==='boxing'?p.score>0:p.correct>0);
    const inactivity=(a,b)=>Number(!eligible(a))-Number(!eligible(b));
    if(r.mode==='boxing')ps.sort((a,b)=>inactivity(a,b)||Number(a.forfeit)-Number(b.forfeit)||Number(b.health>0)-Number(a.health>0)||b.score-a.score||b.health-a.health);
    else ps.sort((a,b)=>inactivity(a,b)||Number(a.forfeit)-Number(b.forfeit)||(a.finished!==null&&b.finished!==null?a.finished-b.finished:a.finished!==null?-1:b.finished!==null?1:b.progress-a.progress)||b.correct-a.correct);
    const tie = ps.length===2&&r.mode==='boxing'&&!ps.some(p=>!eligible(p)||p.health===0)&&ps[0].score===ps[1].score&&ps[0].health===ps[1].health;
    const valid=ps.filter(eligible).length;
    const reward = r.mode==='boxing'?(tie?[10,10]:[20,0]):ps.length>=6?[50,20,10]:[30,15,5];
    const equalRace=(a,b)=>r.mode!=='boxing'&&eligible(a)&&eligible(b)&&a.finished===b.finished&&Math.abs(a.progress-b.progress)<.001&&a.correct===b.correct;
    const results=[];
    for(let i=0;i<ps.length;){
      let end=i+1;while(end<ps.length&&equalRace(ps[i],ps[end]))end++;
      const group=ps.slice(i,end),joint=group.length>1;
      const prize=joint?Math.floor(reward.slice(i,end).reduce((a,b)=>a+b,0)/group.length):(reward[i]||0);
      for(const p of group)results.push({id:p.id,name:p.name,rank:tie?1:i+1,reward:r.friendly||!eligible(p)||valid===0?0:prize,eligible:eligible(p),score:p.score,progress:Math.round(p.progress),correct:p.correct,forfeit:p.forfeit,draw:tie||joint});
      i=end;
    }
    transact(()=>{for(const p of results){if(p.reward)credit(p.id,p.reward,'reward:'+r.id+':'+p.id,'Match reward');
      const points=!p.eligible?0:p.draw?3:p.rank===1?20:p.rank===2?10:p.rank===3?5:0;const lp=r.friendly?0:points;
      db.prepare('UPDATE users SET xp=xp+?,lp=MAX(0,lp+?) WHERE id=?').run(r.friendly||!p.eligible?0:10,lp,p.id);db.prepare('INSERT INTO match_points VALUES(?,?,?)').run(r.id,p.id,lp);if(r.eventId)db.prepare('INSERT INTO event_points VALUES(?,?,?)').run(r.id,p.id,points);
      db.prepare('UPDATE entries SET rank=?,reward=? WHERE match_id=? AND user_id=?').run(p.rank,p.reward,r.id,p.id)}
      db.prepare("UPDATE matches SET status='done' WHERE id=?").run(r.id)});
    countOperation('forfeit',0,ps.filter(p=>p.forfeit).length);
    r.status='done';r.finishedAt=now;r.results=results;
  }
  function applyInput(id,data){
    const {action,value,challengeId,roomId,requestId}=data;
    let r=roomFor(id), p=r?.players.get(id), now=clock();
    if(!r||r.status!=='active'||p.forfeit||p.finished!==null)throw fail(409,'Mashindano hayapo kwenye hatua ya kucheza.');
    if(roomId!==r.id||typeof requestId!=='string'||!/^[-a-zA-Z0-9]{16,64}$/.test(requestId))throw fail(409,'Input does not belong to this match. Update the app.');
    if(p.inputIds.has(requestId)||p.inputIds.size>=2048)return false;
    p.inputIds.add(requestId);
    p.lastSeen=now;
    if(r.arcade){
      if(action!=='drive'||!p.car||now-p.lastInput<(fast?1:75))return false;
      if(!acceptControls(p.car,data,now))return false;
      p.lastInput=now;p.actions++;return true;
    }
    const cool=fast?8:r.mode==='boxing'?500:180;
    if(now-p.lastInput<cool)return false;
    if(r.mode==='racing'){
      if(action==='gate'){
        if(!Number.isInteger(value)||value<0||value>2||!r.challenge||now>r.challenge.expires||challengeId!==r.challenge.id||p.gateAnswered===r.challenge.id)return false;
        p.gateAnswered=r.challenge.id;p.lane=value;
        if(r.challenge.choices[value]===r.challenge.target){p.correct++;p.focus=clamp(p.focus+25,0,100);p.progress+=5}
        else p.wrong++;
      }else if(action==='boost'&&p.focus>=100&&now>=p.boostUntil){p.focus=0;p.boostUntil=now+duration(2500)}
      else if(action==='steer'&&Number.isInteger(value)&&value>=0&&value<3)p.lane=value;
      else if(action==='brake')p.brakeUntil=now+duration(650);
      else return false;
    }else if(r.mode==='sprint'){
      if(action==='step'&&['L','R'].includes(value)){
        const expected=r.pattern[p.stepIndex%r.pattern.length];
        if(value===expected&&p.stamina>=3){p.stepIndex++;p.correct++;p.stamina=clamp(p.stamina-2.1,0,100);p.lastStep=now;p.focus=clamp(p.focus+5,0,100);p.progress+=.75}
        else {p.wrong++;p.stamina=clamp(p.stamina-2,0,100)}
      }else if(action==='boost'&&p.focus>=100&&now>=p.boostUntil){p.focus=0;p.boostUntil=now+duration(2400)}
      else if(action==='pace'){p.lastStep=0}
      else return false;
    }else{
      if(r.phase!=='fight'||p.health===0)return false;
      const q=[...r.players.values()].find(x=>x.id!==id&&!x.forfeit&&x.health>0);
      if(!q)return false;
      if(action==='block'&&p.stamina>=3){p.stamina-=3;p.defenseUntil=now+duration(950)}
      else if(action==='dodge'&&p.stamina>=6){p.stamina-=6;p.dodgeUntil=now+duration(650)}
      else if(action==='attack'&&p.stamina>=7){
        p.stamina-=7;
        if(now<q.defenseUntil||now<q.dodgeUntil){q.score++;q.focus=clamp(q.focus+12,0,100);q.counterUntil=now+duration(1300);q.defenseUntil=0;q.dodgeUntil=0}
        else{q.health=clamp(q.health-7,0,100);p.score+=2;p.correct++;p.focus=clamp(p.focus+9,0,100)}
      }else if(action==='counter'&&now<p.counterUntil&&p.stamina>=8){p.stamina-=8;p.counterUntil=0;q.health=clamp(q.health-10,0,100);p.score+=3;p.correct++;p.focus=clamp(p.focus+15,0,100)}
      else if(action==='focus'&&p.focus>=100){p.focus=0;p.stamina=clamp(p.stamina+24,0,100)}
      else return false;
    }
    p.lastInput=now;p.actions++;return true;
  }
  let lastTick=clock(),lastMaintenance=clock();
  function tick(){
    let now=clock(),dt=clamp((now-lastTick)/1000,0,.25)*(fast?35:1);lastTick=now;
    for(const r of rooms.values()){
      const spec=MODE[r.mode];
      if(waiting(r)){
        if(r.privateRoom&&!privateValid(r,now))continue;
        if(r.eventId){const event=db.prepare('SELECT closes FROM league_events WHERE id=?').get(r.eventId);if(!event||now>=event.closes){for(const id of r.players.keys())removeWaiting(r,id,'event_closed',now);rooms.delete(r.id);continue}}
        for(const [id,p] of r.players)if(now-p.lastSeen>20_000)removeWaiting(r,id,'idle',now);
        if(r.players.size===0){rooms.delete(r.id);continue}
        if(r.players.size>=spec.min&&r.status==='waiting'){r.status='countdown';r.startAt=now+duration(5000)}
        if(r.players.size<spec.min&&r.status==='countdown'){r.status='waiting';r.startAt=null}
        if(r.status==='countdown'&&now>=r.startAt)start(r,now);
      }else if(r.status==='active'){
        const ps=[...r.players.values()];
        for(const p of ps)if(now-p.lastSeen>25_000)p.forfeit=true;
        if(r.arcade){
          const sim=r.arcade;sim.carry+=dt;
          while(sim.carry>=.05&&sim.elapsed<95000){sim.carry-=.05;sim.elapsed+=50;
            stepArcade(ps.map(p=>{p.car.forfeit=p.forfeit;return p.car}),sim.gates,r.track,sim.elapsed,now);
          }
          for(const p of ps){const c=p.car;p.progress=c.progress;p.correct=c.correct;p.wrong=c.wrong;p.focus=c.focus;p.lane=Math.round(clamp(c.offset/4+1,0,2));p.finished=c.finishMs===null?null:r.started+c.finishMs;p.boostUntil=c.boosting?now+1:0}
          if(ps.every(p=>p.forfeit||p.finished!==null)||sim.elapsed>=95000){finish(r,now);continue}
        }else if(r.mode==='boxing'){
          if(ps.some(p=>p.forfeit||p.health===0)){finish(r,now);continue}
          if(now>=r.roundEnds){
            if(r.phase==='fight'&&r.round===3){finish(r,now);continue}
            if(r.phase==='fight'){r.phase='rest';r.roundEnds=now+duration(10_000)}
            else {r.round++;r.phase='fight';r.roundEnds=now+duration(45_000)}
          }
          for(const p of ps)p.stamina=clamp(p.stamina+dt*(r.phase==='rest'?15:3),0,100);
        }else{
          if(r.mode==='racing'&&now>=r.challengeNext)gate(r,now);
          for(const p of ps)if(!p.forfeit&&p.finished===null){
            let speed=r.mode==='racing'?7:3.0;
            if(r.mode==='racing'){if(now<p.brakeUntil)speed*=.55;if(now<p.boostUntil)speed*=1.65}
            else{if(now-p.lastStep<duration(900))speed+=2.8;if(now<p.boostUntil)speed+=4;p.stamina=clamp(p.stamina+dt*(now-p.lastStep<duration(700)?1.6:8),0,100);if(p.stamina<15)speed*=.75}
            p.progress=Math.min(spec.distance,p.progress+speed*dt);if(p.progress>=spec.distance)p.finished=now;
          }
          if(ps.every(p=>p.forfeit||p.finished!==null)){finish(r,now);continue}
        }
        if(now>=r.endsAt)finish(r,now);
      }else if(now-r.finishedAt>5*60_000){for(const id of r.players.keys())if(membership.get(id)===r.id)membership.delete(id);rooms.delete(r.id)}
    }
    if(now-lastMaintenance>=60000){lastMaintenance=now;db.prepare("DELETE FROM operation_counts WHERE minute<=?").run(Math.floor(now/60000)-1440);db.prepare('DELETE FROM sessions WHERE expires<=?').run(now);db.prepare('DELETE FROM pending_registration WHERE expires<=?').run(now);db.prepare('DELETE FROM recovery_codes WHERE expires<=?').run(now);db.prepare('DELETE FROM access_invites WHERE expires<=?').run(now);for(const [key,v] of rate)if(now-v.t>120000)rate.delete(key);for(const [id,n] of queueNotices)if(now-n.at>=noticeLifetime)queueNotices.delete(id);}
    for(const [id,stream] of connections){if(stream.res.destroyed){connections.delete(id);continue}if(!sessionValid(stream.hash,id)){connections.delete(id);stream.res.end();continue}touch(id);const payload=JSON.stringify(snapshot(id));if(!stream.res.write('data: '+payload+'\n\n')){stream.res.end();connections.delete(id)}}
  }
  function snapshot(id){
    let r=roomFor(id);const u=getUser(id),now=clock();if(r?.privateRoom&&waiting(r)&&!privateValid(r,now))r=null;
    const profile=publicUser(u),inventory=db.prepare('SELECT item_id FROM inventory WHERE user_id=?').all(id).map(x=>x.item_id);
    const date=new Date(now).toISOString().slice(0,10),dailyResetAt=Date.parse(date+'T00:00:00Z')+86400000,dailyClaimed=!!db.prepare('SELECT 1 FROM ledger WHERE id=?').get('daily:'+id+':'+date);
    const notice=queueNotices.get(id);
    if(!r)return {user:profile,inventory,dailyClaimed,dailyResetAt,features:{arcadeRacing:arcadeEnabled,privateRooms:privateRoomsEnabled,monthlyRanks:monthlyRanksEnabled},room:null,serverTime:now,...(notice&&now-notice.at<noticeLifetime?{queueNotice:notice}:{})};
    const ps=[...r.players.values()].map(p=>({id:p.id,name:p.name,skin:p.skin,progress:Math.round(p.progress*100)/100,health:Math.round(p.health),stamina:Math.round(p.stamina),focus:Math.round(p.focus),score:p.score,correct:p.correct,wrong:p.wrong,lane:p.lane,finished:p.finished!==null,forfeit:p.forfeit,boost:now<p.boostUntil,block:now<p.defenseUntil,dodge:now<p.dodgeUntil,counter:now<p.counterUntil,stepIndex:p.stepIndex,gateAnswered:p.gateAnswered,...(p.car?{car:carView(p.car)}:{})}));
    return {user:profile,inventory,dailyClaimed,dailyResetAt,features:{arcadeRacing:arcadeEnabled,privateRooms:privateRoomsEnabled,monthlyRanks:monthlyRanksEnabled},serverTime:now,room:{id:r.id,mode:r.mode,eventId:r.eventId,friendly:r.friendly,...(r.privateRoom?{privateRoom:true,privateExpiresAt:r.privateExpiresAt,...(r.privateHost===id&&waiting(r)&&r.privateInvite?{privateInvite:r.privateInvite}:{})}:{}),status:r.status,players:ps,min:MODE[r.mode].min,max:MODE[r.mode].max,distance:r.arcade?ARCADE_DISTANCE:MODE[r.mode].distance,ruleset:r.ruleset,track:r.track,...(r.arcade?{gates:r.arcade.gates,elapsedMs:r.arcade.elapsed}:{}),startAt:r.startAt,started:r.started,endsAt:r.endsAt,challenge:r.challenge,round:r.round,phase:r.phase,roundEnds:r.roundEnds,results:r.results,pattern:r.pattern}};
  }
  function sessionValid(hash,id){
    return !!hash&&!!db.prepare('SELECT 1 FROM sessions s WHERE s.hash=? AND s.user_id=? AND s.expires>? AND NOT EXISTS(SELECT 1 FROM moderation m WHERE m.user_id=s.user_id) AND NOT EXISTS(SELECT 1 FROM deletion_requests d WHERE d.user_id=s.user_id)').get(hash,id,clock());
  }
  function auth(req){const t=tokenFrom(req);if(!t)return null;const s=db.prepare('SELECT user_id FROM sessions WHERE hash=? AND expires>?').get(sha(t),clock());return s?.user_id&&!suspended(s.user_id)?s.user_id:null}
  function revoke(id){db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);const c=connections.get(id);if(c){connections.delete(id);c.res.end()}}
  async function rawBody(req){const chunks=[];let size=0;for await(const c of req){size+=c.length;if(size>16384)throw fail(413,'Ombi ni kubwa mno.');chunks.push(c)}return Buffer.concat(chunks)}
  function parse(raw){try{const data=JSON.parse(raw.toString()||'{}');if(!data||Array.isArray(data)||typeof data!=='object')throw Error();return data}catch{throw fail(400,'JSON batili.')}}
  async function body(req){return parse(await rawBody(req))}
  function session(req,res,id,admin=false){const token=randomBytes(32).toString('hex');db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(token),id,clock()+(admin?8*3600000:30*86400000));res.setHeader('Set-Cookie',cookie(req,token,admin?28800:2592000));return token}
  function role(id){return db.prepare('SELECT role FROM credentials WHERE user_id=?').get(id)?.role||'player'}
  function adminOnly(req){const id=auth(req);if(!id||role(id)!=='admin')throw fail(403,'Access denied.');return id}
  function createAccount(name,email,password,accountRole,inviteCode=null,verified=false){const id=randomUUID();transact(()=>{
    let inviteHash=null;
    if(accountRole==='player'&&registrationMode==='invite'){
      if(typeof inviteCode!=='string'||!/^([a-f0-9]{40})$/.test(inviteCode))throw fail(403,'A valid player invitation is required.');
      inviteHash=sha(inviteCode);
      if(!db.prepare('SELECT 1 FROM access_invites WHERE hash=? AND email=? AND expires>? AND redeemed IS NULL').get(inviteHash,email,clock()))throw fail(403,'Invitation invalid, expired, or already used.');
    }db.prepare('INSERT INTO users(id,name,coins,created) VALUES(?,?,0,?)').run(id,name,clock());db.prepare('INSERT INTO credentials VALUES(?,?,?,?)').run(id,email,password,accountRole);if(accountRole==='player'){credit(id,100,'welcome:'+id,'Welcome bonus');if(verified){db.prepare('INSERT INTO email_verified VALUES(?,?)').run(id,clock());db.prepare('DELETE FROM pending_registration WHERE email=?').run(email)}}if(inviteHash)db.prepare('UPDATE access_invites SET redeemed=?,recipient=? WHERE hash=?').run(clock(),id,inviteHash)});return id}
  function capacity(){const cap=Number(process.env.ARENA_MAX_PLAYERS||0);if(cap>0&&db.prepare("SELECT COUNT(*) n FROM credentials WHERE role='player'").get().n>=cap)throw fail(503,'Registration capacity reached.');}
  function newCode(){return randomBytes(24).toString('hex')}
  function validCode(code){return typeof code==='string'&&/^[a-f0-9]{48}$/.test(code)}
  function putRecovery(id,kind,code,expires){db.prepare('INSERT INTO recovery_codes VALUES(?,?,?,?) ON CONFLICT(user_id,kind) DO UPDATE SET hash=excluded.hash,expires=excluded.expires').run(id,kind,sha(code),expires)}
  function finishRecovery(id,kind,code,hashed){
    const row=db.prepare('SELECT * FROM recovery_codes WHERE user_id=? AND kind=? AND hash=? AND expires>?').get(id,kind,sha(code),clock());
    if(!row||suspended(id))throw fail(400,'Invalid or expired recovery code.');
    transact(()=>{db.prepare('UPDATE credentials SET password=? WHERE user_id=?').run(hashed,id);db.prepare('DELETE FROM recovery_codes WHERE user_id=?').run(id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(id)});
    revoke(id);
  }
  function purgePlayer(id,email){
    transact(()=>{
      // Only no-payment accounts use automatic deletion: financial records require review.
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
      for(const table of ['recovery_codes','email_verified','inventory','entries','match_points','event_points','ledger','moderation','deletion_requests'])db.prepare('DELETE FROM '+table+' WHERE user_id=?').run(id);
      db.prepare('DELETE FROM access_invites WHERE recipient=? OR email=?').run(id,email);
      db.prepare('DELETE FROM pending_registration WHERE email=?').run(email);
      db.prepare('DELETE FROM audit WHERE actor=? OR target=?').run(id,id);
      db.prepare('DELETE FROM credentials WHERE user_id=?').run(id);
      db.prepare('DELETE FROM users WHERE id=?').run(id);
    });
    for(const r of rooms.values()){if(r.status!=='active'){r.players.delete(id);if(r.results)r.results=r.results.filter(p=>p.id!==id)}}
    membership.delete(id);revoke(id);
  }
  function settleOrder(order,d){
    if(!d||d.type!=='deposit'||d.method!=='mobile'||d.currency!==order.currency||d.amount!==order.amount||d.customer_reference!==order.id||typeof d.id!=='string'||(order.provider_id&&order.provider_id!==d.id))throw fail(409,'Payment does not match order.');
    if(order.status==='completed'||(order.status==='failed'&&d.status!=='completed'))return;
    if(d.status==='completed'){credit(order.user_id,order.coins,'payment:'+order.id,'Verified coin purchase');db.prepare("UPDATE orders SET provider_id=?,status='completed' WHERE id=?").run(d.id,order.id)}
    else if(d.status==='failed')db.prepare("UPDATE orders SET provider_id=?,status='failed' WHERE id=?").run(d.id,order.id);
    else db.prepare("UPDATE orders SET provider_id=?,status='pending' WHERE id=?").run(d.id,order.id);
  }
  function limited(key,cap=120){const n=clock();let r=rate.get(key);if(!r||n-r.t>60_000){r={t:n,n:0};rate.set(key,r)}if(++r.n>cap)throw fail(429,'Subiri kidogo.')}
  function safeOrigin(req){if(!req.headers.origin)return;let o;try{o=new URL(req.headers.origin)}catch{throw fail(403,'Origin hairuhusiwi.')}const expected=process.env.ARENA_PUBLIC_ORIGIN;if(expected?o.origin!==expected:o.host!==req.headers.host)throw fail(403,'Origin hairuhusiwi.')}
  function cookie(req,token,maxAge=2592000){return 'arena_session='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+maxAge+((req.socket.encrypted||process.env.ARENA_SECURE_COOKIE==='1')?'; Secure':'')}
  const server=http.createServer(async(req,res)=>{
    if(process.env.ARENA_SECURE_COOKIE==='1')res.setHeader('Strict-Transport-Security','max-age=15552000');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    try{
      const url=new URL(req.url,'http://arena.local'),path=url.pathname,method=req.method;
      if(path.startsWith('/api/')){
        const mobileAccess=method==='POST'&&unityClient(req)&&['/api/login','/api/register','/api/account/verify'].includes(path);
        res.once('finish',()=>{
          const code=res.statusCode;
          if(mobileAccess)countOperation(path.split('/').pop(),code);
          if(code>=500)countOperation('server',code);
        });
        if(method==='POST')safeOrigin(req);
        if(path==='/api/health'&&method==='GET')return json(res,200,{ok:true,version:'1.0.0-rc.7',checkoutEnabled:Boolean(payments.enabled),setupAvailable:Boolean(adminInvite&&adminInvite.length>=32&&!db.prepare("SELECT 1 FROM credentials WHERE role='admin'").get()),registrationMode,emailRecovery:mailer.enabled,features:{arcadeRacing:arcadeEnabled,privateRooms:privateRoomsEnabled,monthlyRanks:monthlyRanksEnabled}});
        if(path==='/api/register'&&method==='POST'){
          limited('register:'+req.socket.remoteAddress,12);const d=await body(req),email=normalizedEmail(d.email);
          if(typeof d.name!=='string'||!/^\p{L}[\p{L}\p{N} _.-]{1,23}$/u.test(d.name)||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||email.length>254||!passwordValid(d.password))throw fail(400,'Name, email and password (12–128 characters) required.');
          if(email===normalizedEmail(adminEmail))throw fail(403,'Use the secure admin setup page.');
          const pass=await hashPassword(d.password);capacity();if(db.prepare('SELECT 1 FROM credentials WHERE email=?').get(email))throw fail(409,'Account already exists.');
          if(registrationMode==='verified'){
            limited('verify-email:'+sha(email),2);
            const registrationId=randomUUID(),code=newCode(),expires=clock()+15*60000;
            db.prepare('INSERT INTO pending_registration VALUES(?,?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET id=excluded.id,name=excluded.name,password=excluded.password,hash=excluded.hash,expires=excluded.expires').run(registrationId,email,d.name,pass,sha(code),expires);
            try{await mailer.send({email,subject:'AKILI ARENA: verify your email',text:'Your one-time verification code is '+code+'. Enter it only in the registration you started. Expires in 15 minutes. If you did not request this, ignore it.'})}catch{db.prepare('DELETE FROM pending_registration WHERE id=?').run(registrationId);throw fail(503,'Email delivery unavailable. Try later.')}
            return json(res,202,{verificationRequired:true,registrationId});
          }
          const id=createAccount(d.name,email,pass,'player',d.invite);const token=session(req,res,id);return json(res,201,{...snapshot(id),token});
        }
        if(path==='/api/account/verify'&&method==='POST'){
          if(registrationMode!=='verified')throw fail(409,'Email verification is not enabled.');
          limited('verify:'+req.socket.remoteAddress,20);const d=await body(req);
          if(typeof d.registrationId!=='string'||!validCode(d.code))throw fail(400,'Invalid or expired verification code.');
          const pending=db.prepare('SELECT * FROM pending_registration WHERE id=? AND hash=? AND expires>?').get(d.registrationId,sha(d.code),clock());
          if(!pending||db.prepare('SELECT 1 FROM credentials WHERE email=?').get(pending.email))throw fail(400,'Invalid or expired verification code.');
          capacity();const id=createAccount(pending.name,pending.email,pending.password,'player',null,true),token=session(req,res,id);
          return json(res,201,{...snapshot(id),token});
        }
        if(path==='/api/account/recovery/request'&&method==='POST'){
          if(!mailer.enabled)throw fail(503,'Email recovery is unavailable. Use saved recovery code.');
          limited('recover-mail-ip:'+req.socket.remoteAddress,12);const d=await body(req),email=normalizedEmail(d.email);
          if(email.length>254||!/^\S+@\S+\.\S+$/.test(email))throw fail(400,'Enter an email.');
          limited('recover-mail:'+sha(email),2);
          const c=db.prepare('SELECT c.user_id FROM credentials c JOIN email_verified v ON v.user_id=c.user_id WHERE c.email=?').get(email);
          if(c&&!suspended(c.user_id)){
            const code=newCode();putRecovery(c.user_id,'email',code,clock()+15*60000);
            try{await mailer.send({email,subject:'AKILI ARENA: password recovery',text:'Your one-time password recovery code is '+code+'. It expires in 15 minutes. Ignore if you did not request it.'})}catch{/* Generic response prevents disclosing account state. */}
          }
          return json(res,202,{ok:true});
        }
        if(path==='/api/account/recovery/redeem'&&method==='POST'){
          limited('recovery:'+req.socket.remoteAddress,12);const d=await body(req),email=normalizedEmail(d.email);
          if(!validCode(d.code)||!passwordValid(d.newPassword)||email.length>254)throw fail(400,'Invalid recovery details.');
          limited('recover-account:'+sha(email),5);
          const c=db.prepare('SELECT user_id FROM credentials WHERE email=?').get(email);
          const row=c&&db.prepare('SELECT * FROM recovery_codes WHERE user_id=? AND hash=? AND expires>?').get(c.user_id,sha(d.code),clock());
          if(!row||suspended(c.user_id))throw fail(400,'Invalid or expired recovery code.');
          const hashed=await hashPassword(d.newPassword);finishRecovery(c.user_id,row.kind,d.code,hashed);
          res.setHeader('Set-Cookie',cookie(req,'',0));return json(res,200,{ok:true});
        }
        if(path==='/api/account/recovery/generate'&&method==='POST'){
          const id=auth(req);if(!id)throw fail(401,'Sign in first.');
          limited('generate-recovery:'+id,5);const d=await body(req),c=db.prepare('SELECT * FROM credentials WHERE user_id=?').get(id);
          if(!c||!passwordValid(d.password)||!await passwordMatches(d.password,c.password)||auth(req)!==id||db.prepare('SELECT password FROM credentials WHERE user_id=?').get(id)?.password!==c.password)throw fail(400,'Invalid password.');
          const code=newCode(),expires=clock()+365*86400000;putRecovery(id,'offline',code,expires);return json(res,201,{code,expires});
        }
        if(path==='/api/account/profile'&&method==='GET'){
          const id=auth(req);if(!id)throw fail(401,'Sign in first.');
          limited('profile:'+id,60);
          const account=db.prepare('SELECT email,role FROM credentials WHERE user_id=?').get(id);
          if(!account)throw fail(401,'Sign in first.');
          return json(res,200,{account,profile:publicUser(getUser(id)),verified:!!db.prepare('SELECT 1 FROM email_verified WHERE user_id=?').get(id)});
        }
        if(path==='/api/account/data'&&method==='GET'){
          const id=auth(req);if(!id)throw fail(401,'Sign in first.');limited('export:'+id,5);
          const c=db.prepare('SELECT email,role FROM credentials WHERE user_id=?').get(id);
          return json(res,200,{account:c,profile:publicUser(getUser(id)),verified:!!db.prepare('SELECT 1 FROM email_verified WHERE user_id=?').get(id),inventory:db.prepare('SELECT item_id FROM inventory WHERE user_id=?').all(id),wallet:db.prepare('SELECT delta,reason,created FROM ledger WHERE user_id=? ORDER BY created DESC LIMIT 1000').all(id),matches:db.prepare('SELECT e.rank,e.reward,m.mode,m.created FROM entries e JOIN matches m ON m.id=e.match_id WHERE e.user_id=? ORDER BY m.created DESC LIMIT 1000').all(id),orders:db.prepare('SELECT id,amount,currency,coins,status,created FROM orders WHERE user_id=?').all(id)});
        }
        if(path==='/api/account/delete'&&method==='POST'){
          const id=auth(req);if(!id||role(id)!=='player')throw fail(403,'Player account required.');
          limited('delete:'+id,5);const d=await body(req),c=db.prepare('SELECT * FROM credentials WHERE user_id=?').get(id);
          if(d.confirmation!=='DELETE'||!c||!passwordValid(d.password)||!await passwordMatches(d.password,c.password)||auth(req)!==id||db.prepare('SELECT password FROM credentials WHERE user_id=?').get(id)?.password!==c.password)throw fail(400,'Confirm DELETE and enter your current password.');
          if([...rooms.values()].some(r=>r.status==='active'&&r.players.has(id)))throw fail(409,'Finish your active match first.');
          leave(id);
          if(db.prepare('SELECT 1 FROM orders WHERE user_id=?').get(id)){
            transact(()=>{db.prepare("INSERT INTO deletion_requests VALUES(?,?,'review') ON CONFLICT(user_id) DO NOTHING").run(id,clock());db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);db.prepare('DELETE FROM recovery_codes WHERE user_id=?').run(id)});
            revoke(id);res.setHeader('Set-Cookie',cookie(req,'',0));return json(res,202,{deleted:false,review:true});
          }
          purgePlayer(id,c.email);res.setHeader('Set-Cookie',cookie(req,'',0));return json(res,200,{deleted:true});
        }
        if(path==='/api/admin/setup'&&method==='POST'){
          limited('admin-setup:'+req.socket.remoteAddress,5);const d=await body(req),email=normalizedEmail(d.email);
          if(!adminEmail||!adminInvite||adminInvite.length<32||email!==normalizedEmail(adminEmail)||!equal(d.invite,adminInvite)||!passwordValid(d.password))throw fail(403,'Invalid admin setup details.');
          const pass=await hashPassword(d.password);if(db.prepare("SELECT 1 FROM credentials WHERE role='admin' OR email=?").get(email))throw fail(409,'Admin already configured.');
          const id=createAccount('TIDA Academy',email,pass,'admin');session(req,res,id,true);return json(res,201,{ok:true});
        }
        if(path==='/api/login'&&method==='POST'){
          limited('login:'+req.socket.remoteAddress,15);const d=await body(req),email=normalizedEmail(d.email);
          if(email.length>254||!passwordValid(d.password))throw fail(401,'Invalid email or password.');
          const accountLimit='login-account:'+sha(email);limited(accountLimit,8);
          const c=db.prepare('SELECT * FROM credentials WHERE email=?').get(email);
          if(!await passwordMatches(d.password,c?.password)||!c||suspended(c.user_id)||db.prepare('SELECT password FROM credentials WHERE user_id=?').get(c.user_id)?.password!==c.password)throw fail(401,'Invalid email or password.');
          rate.delete(accountLimit);const token=session(req,res,c.user_id,c.role==='admin');return json(res,200,{...snapshot(c.user_id),role:c.role,...(c.role==='player'?{token}:{})});
        }
        if(path==='/api/account/password'&&method==='POST'){
          const id=auth(req);if(!id)throw fail(401,'Ingia kwanza.');
          limited('password:'+id,5);const d=await body(req),c=db.prepare('SELECT * FROM credentials WHERE user_id=?').get(id);
          if(!c||!passwordValid(d.currentPassword)||!passwordValid(d.newPassword)||d.currentPassword===d.newPassword||!await passwordMatches(d.currentPassword,c.password))throw fail(400,'Check the current password and choose a new one (12–128 characters).');
          const next=await hashPassword(d.newPassword);
          // Recheck after asynchronous password derivation; concurrent updates cannot overwrite a changed password.
          if(auth(req)!==id||db.prepare('SELECT password FROM credentials WHERE user_id=?').get(id)?.password!==c.password)throw fail(409,'Session changed. Sign in again.');
          transact(()=>{db.prepare('UPDATE credentials SET password=? WHERE user_id=?').run(next,id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);db.prepare('DELETE FROM recovery_codes WHERE user_id=?').run(id);audit(id,'password-change',id,'All previous sessions revoked')});
          revoke(id);const token=session(req,res,id,c.role==='admin');return json(res,200,{ok:true,...(c.role==='player'?{token}:{})});
        }
        if(path==='/api/logout'&&method==='POST'){const t=tokenFrom(req);if(t){const hash=sha(t);db.prepare('DELETE FROM sessions WHERE hash=?').run(hash);for(const [id,c] of connections)if(c.hash===hash){connections.delete(id);c.res.end()}}res.setHeader('Set-Cookie',cookie(req,'',0));return json(res,200,{ok:true})}
        if(path==='/api/auth'&&method==='POST'){
          if(!fast)throw fail(410,'Use email registration.');
          limited('auth:'+req.socket.remoteAddress,30);const {name}=await body(req);if(typeof name!=='string'||!/^\p{L}[\p{L}\p{N} _.-]{1,23}$/u.test(name.trim()))throw fail(400,'Andika jina lenye herufi 2–24.');
          const existing=auth(req);if(existing)return json(res,200,snapshot(existing));
          const id=randomUUID(),token=randomBytes(32).toString('hex');
          transact(()=>{db.prepare('INSERT INTO users(id,name,coins,created) VALUES(?,?,0,?)').run(id,name.trim(),clock());credit(id,100,'welcome:'+id,'Welcome bonus');db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(token),id,clock()+30*86400000)});
          res.setHeader('Set-Cookie',cookie(req,token));return json(res,201,snapshot(id));
        }
        if(path==='/api/admin/operations'&&method==='GET'){
          adminOnly(req);
          const since=clock()-86400000;
          const tickets=paginated(db,url,100,`SELECT t.id,u.name,t.topic,t.order_id,o.status payment,t.status,t.created
           FROM help_tickets t JOIN users u ON t.user_id=u.id LEFT JOIN orders o ON o.id=t.order_id
           ORDER BY (t.status='closed'),t.created ASC,t.id ASC`,'tickets');
          const games=db.prepare(`SELECT mode,COUNT(*) games FROM matches WHERE created>=? AND status='done' GROUP BY mode`).all(since);
          const audience=db.prepare(`SELECT COUNT(*) players,COALESCE(SUM(n>1),0) repeatPlayers FROM
           (SELECT e.user_id, COUNT(*) n FROM entries e JOIN matches m ON m.id=e.match_id WHERE m.status='done' AND m.created>=? GROUP BY e.user_id)`).get(since);
          const delayed=db.prepare("SELECT COUNT(*) n FROM orders WHERE status IN ('unknown','initiating','pending') AND created<=?").get(clock()-900000).n;
          const flow=db.prepare("SELECT COUNT(*) started,COALESCE(SUM(status='done'),0) completed,COALESCE(SUM(status='cancelled'),0) cancelled,COALESCE(SUM(status='active'),0) active FROM matches WHERE created>=?").get(since);
          const counters=db.prepare('SELECT kind,code,SUM(n) n,MAX(minute) latest FROM operation_counts WHERE minute>? GROUP BY kind,code ORDER BY latest DESC,kind,code').all(Math.floor(clock()/60000)-1440);
          return json(res,200,{...tickets,games,audience,delayed,flow,counters});
        }
        if(path==='/api/admin/support'&&method==='POST'){
          const actor=adminOnly(req),d=await body(req);
          if(adminOnly(req)!==actor)throw fail(403,'Access denied.');
          if(typeof d.id!=='string'||!['review','closed'].includes(d.status))throw fail(400,'Invalid update.');
          transact(()=>{
            const updated=db.prepare("UPDATE help_tickets SET status=?,updated=? WHERE id=? AND status=?").run(d.status,clock(),d.id,d.status==='review'?'open':'review');
            if(!updated.changes)throw fail(409,'Hali imebadilika. Sasisha ukurasa.');
            audit(actor,'support-'+d.status,d.id,'Ticket status only');
          });
          return json(res,200,{ok:true});
        }
        if(path==='/api/admin/metrics'&&method==='GET'){
          adminOnly(req);
          return json(res,200,{users:db.prepare('SELECT COUNT(*) n FROM users').get().n,rooms:rooms.size,live:[...rooms.values()].filter(r=>r.status==='active').reduce((n,r)=>n+r.players.size,0),orders:db.prepare('SELECT COUNT(*) n FROM orders').get().n,coins:db.prepare('SELECT COALESCE(SUM(coins),0) n FROM users').get().n,completed:db.prepare("SELECT COUNT(*) n FROM matches WHERE status='done'").get().n});
        }
        if(path==='/api/admin/leagues'&&method==='GET'){adminOnly(req);return json(res,200,paginated(db,url,100,'SELECT e.*,CASE WHEN f.event_id IS NULL THEN 0 ELSE 1 END friendly FROM league_events e LEFT JOIN friendly_events f ON f.event_id=e.id ORDER BY opens DESC,e.id ASC','events'))}
        if(path==='/api/admin/leagues'&&method==='POST'){
          const actor=adminOnly(req);limited('admin-league:'+actor,20);const d=await body(req),opens=Date.parse(d.opens),closes=Date.parse(d.closes);if(adminOnly(req)!==actor)throw fail(403,'Access denied.');
          if(typeof d.title!=='string'||d.title.trim().length<3||d.title.trim().length>60||(typeof d.mode!=='string'||!Object.hasOwn(MODE,d.mode))||!Number.isFinite(opens)||!Number.isFinite(closes)||closes<=clock()||closes<=opens||closes-opens>31*86400000)throw fail(400,'Invalid league schedule.');
          const prior=db.prepare('SELECT e.id FROM league_events e LEFT JOIN friendly_events f ON f.event_id=e.id WHERE e.title=? AND e.mode=? AND e.opens=? AND e.closes=? AND (f.event_id IS NOT NULL)=?').get(d.title.trim(),d.mode,opens,closes,d.friendly===true?1:0);if(prior)return json(res,200,{id:prior.id,existing:true});
          const id=randomUUID();transact(()=>{db.prepare('INSERT INTO league_events VALUES(?,?,?,?,?,?)').run(id,d.title.trim(),d.mode,opens,closes,clock());if(d.friendly===true)db.prepare('INSERT INTO friendly_events VALUES(?)').run(id);audit(actor,'create-league',id,d.title.trim())});return json(res,201,{id});
        }
        if(path==='/api/admin/orders'&&method==='GET'){adminOnly(req);return json(res,200,{enabled:payments.enabled,unresolved:db.prepare("SELECT COUNT(*) n FROM orders WHERE status IN ('initiating','unknown','pending')").get().n,...paginated(db,url,50,'SELECT id,amount,currency,coins,status,created FROM orders ORDER BY created DESC,id ASC','orders')})}
        if(path==='/api/admin/players'&&method==='GET'){adminOnly(req);return json(res,200,paginated(db,url,200,"SELECT u.id,u.name,u.coins,u.xp,u.lp,CASE WHEN d.user_id IS NOT NULL THEN 'deletion_review' WHEN m.user_id IS NULL THEN 'active' ELSE 'suspended' END status,m.reason FROM users u JOIN credentials c ON c.user_id=u.id LEFT JOIN moderation m ON m.user_id=u.id LEFT JOIN deletion_requests d ON d.user_id=u.id WHERE c.role='player' ORDER BY u.lp DESC,u.created DESC,u.id ASC","players"))}
        if(path==='/api/admin/moderate'&&method==='POST'){
          const actor=adminOnly(req);limited('moderate:'+actor,30);const d=await body(req);if(adminOnly(req)!==actor)throw fail(403,'Access denied.');
          if(typeof d.id!=='string'||role(d.id)!=='player'||!getUser(d.id)||typeof d.suspend!=='boolean'||typeof d.reason!=='string'||d.reason.trim().length<3||d.reason.trim().length>160)throw fail(400,'Choose a player and enter a reason (3–160 characters).');
          if(db.prepare('SELECT 1 FROM deletion_requests WHERE user_id=?').get(d.id))throw fail(409,'Account deletion is under review. Moderation cannot restore or suspend it.');
          const reason=d.reason.trim();
          transact(()=>{if(d.suspend){db.prepare('INSERT INTO moderation VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET reason=excluded.reason,changed=excluded.changed,actor=excluded.actor').run(d.id,reason,clock(),actor);db.prepare('DELETE FROM sessions WHERE user_id=?').run(d.id)}else db.prepare('DELETE FROM moderation WHERE user_id=?').run(d.id);audit(actor,d.suspend?'suspend':'restore',d.id,reason)});
          if(d.suspend){revoke(d.id);leave(d.id)}return json(res,200,{ok:true});
        }
        if(path==='/api/admin/invites'&&method==='POST'){
          const actor=adminOnly(req);if(registrationMode!=='invite')throw fail(409,'Player invitations disabled.');limited('invite:'+actor,30);const d=await body(req),email=normalizedEmail(d.email);if(adminOnly(req)!==actor)throw fail(403,'Access denied.');
          if(!/^\S+@\S+\.\S+$/.test(email)||email.length>254||email===normalizedEmail(adminEmail)||db.prepare('SELECT 1 FROM credentials WHERE email=?').get(email))throw fail(400,'Choose an email without an existing account.');
          const code=randomBytes(20).toString('hex'),now=clock(),expires=now+7*86400000;
          transact(()=>{db.prepare('UPDATE access_invites SET expires=? WHERE email=? AND redeemed IS NULL AND expires>?').run(now,email,now);db.prepare('INSERT INTO access_invites(hash,email,issuer,created,expires) VALUES(?,?,?,?,?)').run(sha(code),email,actor,now,expires);audit(actor,'issue-invite','player-registration','One-time invitation issued')});
          return json(res,201,{code,expires});
        }
        if(path==='/api/admin/deletions'&&method==='GET'){adminOnly(req);return json(res,200,paginated(db,url,100,'SELECT d.user_id,u.name,d.created,d.status FROM deletion_requests d JOIN users u ON u.id=d.user_id ORDER BY d.created ASC,d.user_id ASC','requests'))}
        if(path==='/api/admin/audit'&&method==='GET'){adminOnly(req);return json(res,200,paginated(db,url,100,'SELECT a.action,a.target,a.detail,a.created,u.name actor FROM audit a JOIN users u ON u.id=a.actor ORDER BY a.created DESC,a.id ASC','events'))}
        if(path==='/api/webhooks/abliner'&&method==='POST'){
          const raw=await rawBody(req);if(!verifyWebhook(req.headers,raw,payments.secret,clock()))throw fail(401,'Invalid signature.');
          const e=parse(raw);if(typeof e.id!=='string'||!['transaction.completed','transaction.failed'].includes(e.event)||!e.data||e.event!=='transaction.'+e.data.status)throw fail(400,'Invalid event.');
          transact(()=>{if(db.prepare('SELECT 1 FROM webhook_events WHERE id=?').get(e.id))return;const order=db.prepare('SELECT * FROM orders WHERE id=?').get(e.data.customer_reference);if(!order)throw fail(404,'Unknown order.');settleOrder(order,e.data);db.prepare('INSERT INTO webhook_events VALUES(?,?)').run(e.id,clock())});return json(res,200,{ok:true});
        }
        const id=auth(req);if(!id)throw fail(401,'Ingia kwanza.');
        if(role(id)==='admin')throw fail(403,'Admin account is not a player.');
        if(path==='/api/support'&&method==='GET'){
          return json(res,200,{tickets:db.prepare('SELECT id,topic,status,created FROM help_tickets WHERE user_id=? ORDER BY created DESC,rowid DESC LIMIT 20').all(id)});
        }
        if(path==='/api/support'&&method==='POST'){
          limited('support:'+id,8);
          const d=await body(req);
          if(auth(req)!==id)throw fail(401,'Ingia kwanza.');
          if(!['payment','access','game','wallet'].includes(d.topic))throw fail(400,'Chagua aina ya msaada.');
          const ref=d.topic==='payment'?d.orderId:null;
          if(d.topic==='payment'&&(typeof ref!=='string'||!db.prepare('SELECT 1 FROM orders WHERE user_id=? AND id=?').get(id,ref)))throw fail(400,'Hakiki namba ya agizo lako.');
          const existing=db.prepare("SELECT id,status FROM help_tickets WHERE user_id=? AND topic=? AND order_id IS ? AND status!='closed'").get(id,d.topic,ref);
          if(existing)return json(res,200,existing);
          const ticket=randomUUID();
          db.prepare("INSERT INTO help_tickets VALUES(?,?,?,?,'open',?,?)").run(ticket,id,d.topic,ref,clock(),clock());
          return json(res,201,{id:ticket,status:'open'});
        }
        if(path==='/api/payments/packs'&&method==='GET'){
          const pending=db.prepare("SELECT id,status,coins,currency,amount FROM orders WHERE user_id=? AND status IN ('pending','initiating','unknown') ORDER BY created DESC LIMIT 1").get(id);
          const last=db.prepare('SELECT id,status,coins,currency,amount FROM orders WHERE user_id=? ORDER BY created DESC LIMIT 1').get(id);
          const activity=db.prepare('SELECT delta,reason,created FROM ledger WHERE user_id=? ORDER BY created DESC,rowid DESC LIMIT 10').all(id);
          const history=db.prepare("SELECT m.mode,m.created,m.status,e.rank,e.reward,e.fee FROM entries e JOIN matches m ON m.id=e.match_id WHERE e.user_id=? AND m.status IN ('done','cancelled') ORDER BY m.created DESC LIMIT 10").all(id);
          return json(res,200,{enabled:payments.enabled,packs:payments.enabled?Object.values(PACKS):[],pending:pending||null,last:last||null,owner:id,balance:getUser(id).coins,activity,history});
        }
        if(path==='/api/payments/start'&&method==='POST'){
          if(!payments.enabled)throw fail(503,'Mobile money purchases are disabled.');
          if(!db.prepare("SELECT 1 FROM credentials WHERE user_id=? AND role='player'").get(id))throw fail(403,'Player account required.');
          limited('payment:'+id,4);const d=await body(req),pack=typeof d.pack==='string'&&Object.hasOwn(PACKS,d.pack)?PACKS[d.pack]:null;if(auth(req)!==id)throw fail(401,'Ingia kwanza.');if(!pack||typeof d.phone!=='string'||typeof d.requestId!=='string'||!/^255[67]\d{8}$/.test(d.phone||'')||!/^[-a-zA-Z0-9]{16,64}$/.test(d.requestId||''))throw fail(400,'Invalid payment request.');
          if(d.owner!==undefined&&d.owner!==id)throw fail(409,'Account changed.');
          if((d.expectedAmount!==undefined&&d.expectedAmount!==pack.amount)||(d.expectedCoins!==undefined&&d.expectedCoins!==pack.coins))throw fail(409,'Package changed.');
          const orderId='AC-'+sha(id+':'+d.requestId).slice(0,40);
          const previous=db.prepare('SELECT status,amount,coins FROM orders WHERE id=? AND user_id=?').get(orderId,id);
          if(previous){
            if(previous.amount!==pack.amount||previous.coins!==pack.coins)throw fail(409,'Package changed.');
            return json(res,200,{id:orderId,status:previous.status});
          }
          if(db.prepare("SELECT 1 FROM orders WHERE user_id=? AND status IN ('pending','initiating','unknown')").get(id))throw fail(409,'Reconcile the existing payment first.');
          db.prepare("INSERT INTO orders(id,user_id,amount,coins,currency,status,created) VALUES(?,?,?,?,?,'initiating',?)").run(orderId,id,pack.amount,pack.coins,'TZS',clock());
          try{const remote=await payments.deposit(orderId,pack.amount,d.phone);const order=db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);transact(()=>settleOrder(order,remote));}
          catch{db.prepare("UPDATE orders SET status='unknown' WHERE id=? AND status='initiating'").run(orderId);}
          return json(res,202,{id:orderId,status:db.prepare('SELECT status FROM orders WHERE id=?').get(orderId).status});
        }
        if(path==='/api/payments/status'&&method==='GET'){
          const order=db.prepare('SELECT * FROM orders WHERE id=? AND user_id=?').get(url.searchParams.get('id'),id);if(!order)throw fail(404,'Order not found.');
          if(payments.enabled&&!['completed','failed'].includes(order.status)){limited('reconcile:'+id,10);let remote;
            try{remote=await payments.lookup(order.id)}catch{throw fail(503,'Hali ya malipo haijapatikana. Usilipe tena.')}
            if(remote)transact(()=>settleOrder(db.prepare('SELECT * FROM orders WHERE id=?').get(order.id),remote))}
          const updated=db.prepare('SELECT id,status,amount,coins,currency FROM orders WHERE id=?').get(order.id);return json(res,200,updated);
        }
        // Monthly standings are a read-only projection, never an economy adjustment.
        // Use the recorded match start time: no completion timestamp exists in legacy rows.
        if(path==='/api/monthly-ranks'&&method==='GET'){
          if(!monthlyRanksEnabled)throw fail(404,'Monthly rankings are not enabled.');
          if(url.search)throw fail(400,'Only the current UTC month is available.');
          limited('monthly-ranks:'+id,30);
          const now=new Date(clock()), year=now.getUTCFullYear(), month=now.getUTCMonth();
          const starts=Date.UTC(year,month,1),ends=Date.UTC(year,month+1,1);
          const rows=db.prepare(`SELECT u.name,SUM(mp.lp) lp FROM matches m
            JOIN match_points mp ON mp.match_id=m.id
            JOIN entries e ON e.match_id=mp.match_id AND e.user_id=mp.user_id
            JOIN users u ON u.id=mp.user_id JOIN credentials c ON c.user_id=u.id
            WHERE m.status='done' AND m.created>=? AND m.created<? AND m.created<=?
            AND m.mode IN ('racing','boxing','sprint') AND mp.lp>0 AND e.fee>0
            AND e.rank>0 AND e.reward IS NOT NULL AND c.role='player'
            AND NOT EXISTS(SELECT 1 FROM match_events me JOIN friendly_events f ON f.event_id=me.event_id WHERE me.match_id=m.id)
            AND NOT EXISTS(SELECT 1 FROM moderation mo WHERE mo.user_id=u.id)
            AND NOT EXISTS(SELECT 1 FROM deletion_requests dr WHERE dr.user_id=u.id)
            GROUP BY u.id ORDER BY lp DESC,u.id ASC LIMIT 50`).all(starts,ends,now.getTime());
          let rank=0,previous=null;
          const players=rows.map((row,i)=>{if(row.lp!==previous){rank=i+1;previous=row.lp}return {name:row.name,lp:row.lp,rank}});
          return json(res,200,{period:new Date(starts).toISOString().slice(0,7),starts,ends,basis:'match-start-utc',players});
        }
        touch(id);
        if(path==='/api/events'&&method==='GET'){
          const old=connections.get(id);if(old)old.res.end();
          res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});
          res.write('data: '+JSON.stringify(snapshot(id))+'\n\n');
          connections.set(id,{res,hash:sha(tokenFrom(req))});req.on('close',()=>{if(connections.get(id)?.res===res)connections.delete(id)});return;
        }
        if(path==='/api/state'&&method==='GET'){if(!fast)limited('state:'+id,roomFor(id)?.arcade?450:180);return json(res,200,snapshot(id));}
        if(path==='/api/leagues'&&method==='GET')return json(res,200,{events:db.prepare('SELECT e.id,e.title,e.mode,e.opens,e.closes,CASE WHEN f.event_id IS NULL THEN 0 ELSE 1 END friendly FROM league_events e LEFT JOIN friendly_events f ON f.event_id=e.id WHERE closes>? ORDER BY opens LIMIT 30').all(clock())});
        if(path==='/api/league-ranks'&&method==='GET'){const eventId=url.searchParams.get('id');if(!db.prepare('SELECT 1 FROM league_events WHERE id=?').get(eventId))throw fail(404,'League not found.');return json(res,200,{players:db.prepare("SELECT u.name,SUM(COALESCE(ep.points,mp.lp,CASE e.rank WHEN 1 THEN CASE WHEN e.reward>0 THEN 20 ELSE 0 END WHEN 2 THEN CASE WHEN e.reward>0 THEN 10 ELSE 0 END WHEN 3 THEN CASE WHEN e.reward>0 THEN 5 ELSE 0 END ELSE 0 END)) lp FROM entries e JOIN matches m ON e.match_id=m.id JOIN match_events me ON m.id=me.match_id JOIN users u ON u.id=e.user_id LEFT JOIN match_points mp ON mp.match_id=e.match_id AND mp.user_id=e.user_id LEFT JOIN event_points ep ON ep.match_id=e.match_id AND ep.user_id=e.user_id WHERE m.status='done' AND me.event_id=? AND NOT EXISTS(SELECT 1 FROM moderation mo WHERE mo.user_id=u.id) AND NOT EXISTS(SELECT 1 FROM deletion_requests dr WHERE dr.user_id=u.id) GROUP BY u.id ORDER BY lp DESC LIMIT 50").all(eventId)})}
        if(path==='/api/leaderboard'&&method==='GET')return json(res,200,{players:db.prepare("SELECT u.name,u.xp,u.lp FROM users u JOIN credentials c ON c.user_id=u.id WHERE c.role='player' AND NOT EXISTS(SELECT 1 FROM moderation m WHERE m.user_id=u.id) AND NOT EXISTS(SELECT 1 FROM deletion_requests dr WHERE dr.user_id=u.id) ORDER BY u.lp DESC,u.xp DESC LIMIT 50").all()});
        if(path==='/api/history'&&method==='GET')return json(res,200,{matches:db.prepare('SELECT m.mode,m.created,e.rank,e.reward FROM entries e JOIN matches m ON m.id=e.match_id WHERE user_id=? AND m.status=\'done\' ORDER BY m.created DESC LIMIT 20').all(id)});
        if(method!=='POST')throw fail(404,'Haipatikani.');
        limited((path==='/api/input'?'input:':'post:')+id,path==='/api/input'?(roomFor(id)?.arcade?900:450):90);
        const data=await body(req);if(auth(req)!==id)throw fail(401,'Ingia kwanza.');
        if(path==='/api/private-room/create'){createPrivate(id,data);return json(res,200,snapshot(id))}
        if(path==='/api/private-room/join'){joinPrivate(id,data);return json(res,200,snapshot(id))}
        if(path==='/api/join'){join(id,data.mode,data.eventId||null,data.ruleset===undefined||data.ruleset===null||data.ruleset===''?'legacy':data.ruleset,data.track??0);return json(res,200,snapshot(id))}
        if(path==='/api/leave'){
          const current=roomFor(id);
          if(!current&&unityClient(req)&&(data.roomId===''||data.roomId===null)&&data.waitingOnly===true)
            return json(res,200,snapshot(id));
          if(data.roomId!==undefined&&data.roomId!==current?.id)throw fail(409,'Chumba kimebadilika.');
          if(current?.status==='active'&&data.waitingOnly===true)throw fail(409,'Mechi imeanza. Chagua Acha kuthibitisha.');
          leave(id);
          // Retain the forfeit for results and accounting, without trapping the player in this room.
          if(current?.status==='active'&&data.detach===true&&data.roomId===current.id)membership.delete(id);
          return json(res,200,snapshot(id));
        }
        if(path==='/api/input'){
          const accepted=applyInput(id,data);
          const room=roomFor(id);
          if(room?.arcade)return json(res,200,{accepted,roomId:room.id,sequence:room.players.get(id)?.car?.sequence??-1});
          if(room?.mode==='sprint')return json(res,200,{accepted,roomId:room.id,stepIndex:room.players.get(id).stepIndex});
          return json(res,200,{accepted});
        }
        if(path==='/api/daily'){
          const date=new Date(clock()).toISOString().slice(0,10);transact(()=>credit(id,20,'daily:'+id+':'+date,'Daily bonus'));return json(res,200,snapshot(id));
        }
        if(path==='/api/buy'){
          const item=typeof data.item==='string'&&Object.hasOwn(ITEMS,data.item)?ITEMS[data.item]:null;if(!item)throw fail(400,'Bidhaa haipo.');
          transact(()=>{if(!db.prepare('SELECT 1 FROM inventory WHERE user_id=? AND item_id=?').get(id,item.id)){credit(id,-item.price,'buy:'+id+':'+item.id,'Cosmetic: '+item.name);db.prepare('INSERT INTO inventory VALUES(?,?)').run(id,item.id)}});return json(res,200,snapshot(id));
        }
        if(path==='/api/equip'){
          if(data.item!=='default'&&!db.prepare('SELECT 1 FROM inventory WHERE user_id=? AND item_id=?').get(id,data.item))throw fail(403,'Huna bidhaa hii.');
          db.prepare('UPDATE users SET skin=? WHERE id=?').run(data.item,id);return json(res,200,snapshot(id));
        }
        throw fail(404,'Haipatikani.');
      }
      if(method!=='GET'&&method!=='HEAD')throw fail(405,'Method not allowed');
      const relative=path==='/'?'admin.html':decodeURIComponent(path).replace(/^\//,'');
      const file=resolve(PUBLIC,relative);if(!file.startsWith(PUBLIC+'/')||!existsSync(file)||!statSync(file).isFile())throw fail(404,'Haipatikani.');
      const bytes=readFileSync(file);res.writeHead(200,{'Content-Type':MIME[extname(file)]||'application/octet-stream','Cache-Control':relative.endsWith('.html')?'no-cache':'public, max-age=300'});res.end(method==='HEAD'?undefined:bytes);
    }catch(e){if(!e.status)console.error(e);json(res,e.status||500,{error:e.status?e.message:'Tatizo limetokea kwenye server.'})}
  });
  server.requestTimeout=15000;server.headersTimeout=10000;server.keepAliveTimeout=5000;
  const timer=setInterval(()=>{try{tick()}catch(e){console.error('tick error',e)}},fast?25:120);timer.unref();
  server.on('close',()=>{clearInterval(timer);for(const {res} of connections.values())res.end();db.close()});
  return {server,db,rooms,close:()=>{for(const {res} of connections.values())res.end();server.close();}};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const app=createArena();const port=Number(process.env.PORT||3000);app.server.listen(port,'0.0.0.0',()=>console.log('AKILI ARENA listening on port '+port));
}
