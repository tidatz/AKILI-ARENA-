import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createArena} from '../server.mjs';
const start=Date.UTC(2026,11,1), end=Date.UTC(2027,0,1);
async function setup(options={}){
 let now=end-1;
 const app=createArena({dbPath:':memory:',registrationMode:'open',payments:{enabled:false},mailer:{enabled:false},clock:()=>now,...options});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;
 async function call(path,data,token){
  const res=await fetch(base+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:data===undefined?undefined:JSON.stringify(data)});
  return {status:res.status,data:await res.json(),cache:res.headers.get('cache-control')};
 }
 async function player(n){
  const r=await call('register',{name:'Rank Fixture '+n,email:'rank'+n+'@example.invalid',password:'test-only-password-2026'});
  assert.equal(r.status,201);return {id:r.data.user.id,token:r.data.token,name:r.data.user.name};
 }
 function match(p,{at=start,lp=20,status='done',fee=10,rank=1,reward=20,record=true,mode='boxing',event=null}={}){
  const m=randomUUID();
  app.db.prepare('INSERT INTO matches VALUES(?,?,?,?)').run(m,mode,status,at);
  app.db.prepare('INSERT INTO entries VALUES(?,?,?,?,?)').run(m,p.id,fee,rank,reward);
  if(record)app.db.prepare('INSERT INTO match_points VALUES(?,?,?)').run(m,p.id,lp);
  if(event)app.db.prepare('INSERT INTO match_events VALUES(?,?)').run(m,event);
  return m;
 }
 return {app,call,player,match,setNow:v=>{now=v},close:()=>new Promise(r=>{app.server.once('close',r);app.close()})};
}
test('Monthly ranking is off by default and requires a real player session',async()=>{
 const a=await setup();try{
  const p=await a.player(1);
  assert.equal((await a.call('health')).data.features.monthlyRanks,false);
  assert.equal((await a.call('state',undefined,p.token)).data.features.monthlyRanks,false);
  assert.equal((await a.call('monthly-ranks')).status,401);
  assert.equal((await a.call('monthly-ranks',undefined,p.token)).status,404);
  assert.equal((await a.call('leaderboard',undefined,p.token)).status,200);
 }finally{await a.close()}
});
test('Monthly ranking uses confirmed points, exact UTC start boundary and shared ties, never changes balances',async()=>{
 const a=await setup({monthlyRanksEnabled:true});try{
  const [p,q,r]=await Promise.all([1,2,3].map(n=>a.player(n)));
  a.match(p,{at:start,lp:20});a.match(p,{at:end-1,lp:10});
  a.match(q,{at:start+1,lp:30});a.match(r,{at:start+1,lp:5});
  // All-time LP is intentionally unrelated to this projection.
  a.app.db.prepare('UPDATE users SET lp=777,xp=900 WHERE id=?').run(r.id);
  a.match(r,{at:start-1,lp:100});a.match(r,{at:end,lp:100});
  a.match(r,{record:false});a.match(r,{status:'cancelled',lp:99});
  a.match(r,{status:'active',lp:99});a.match(r,{fee:0,lp:90});
  a.match(r,{rank:null,lp:99});a.match(r,{reward:null,lp:99});a.match(r,{mode:'unknown',lp:99});
  const event=randomUUID();a.app.db.prepare('INSERT INTO league_events VALUES(?,?,?,?,?,?)').run(event,'Fixture friendly','boxing',start,end,start);
  a.app.db.prepare('INSERT INTO friendly_events VALUES(?)').run(event);
  a.match(r,{event,lp:100});
  const changes=()=>a.app.db.prepare('SELECT total_changes() n').get().n;
  const before=changes(), reply=await a.call('monthly-ranks',undefined,p.token);
  assert.equal(reply.status,200);assert.equal(reply.cache,'no-store');
  assert.deepEqual(Object.keys(reply.data),['period','starts','ends','basis','players']);
  assert.equal(reply.data.period,'2026-12');assert.equal(reply.data.starts,start);assert.equal(reply.data.ends,end);
  assert.equal(reply.data.basis,'match-start-utc');
  const ties=[p,q].sort((a,b)=>a.id<b.id?-1:1).map(x=>({name:x.name,lp:30,rank:1}));
  assert.deepEqual(reply.data.players,[...ties,{name:r.name,lp:5,rank:3}]);
  assert.deepEqual((await a.call('monthly-ranks',undefined,q.token)).data,reply.data);
  assert.equal(changes(),before);
  assert.equal((await a.call('health')).data.features.monthlyRanks,true);
  assert.equal((await a.call('state',undefined,p.token)).data.features.monthlyRanks,true);
  assert.equal((await a.call('monthly-ranks?month=2025-01',undefined,p.token)).status,400);
  a.setNow(end);
  assert.deepEqual((await a.call('monthly-ranks',undefined,p.token)).data.players,[{name:r.name,lp:100,rank:1}]);
  assert.equal((await a.call('monthly-ranks',undefined,p.token)).data.period,'2027-01');
  assert.equal(changes(),before);
 }finally{await a.close()}
});
test('Monthly ranking excludes suspended, deletion-review, nonplayer and unknown-point accounts',async()=>{
 const a=await setup({monthlyRanksEnabled:true});try{
  const [p,q,r,s,u]=await Promise.all([1,2,3,4,5].map(n=>a.player(n)));
  for(const x of [p,q,r,s])a.match(x);
  a.app.db.prepare('INSERT INTO moderation VALUES(?,?,?,?)').run(q.id,'Fixture',start,p.id);
  a.app.db.prepare('INSERT INTO deletion_requests VALUES(?,?,?)').run(r.id,start,'review');
  a.app.db.prepare("UPDATE credentials SET role='admin' WHERE user_id=?").run(s.id);
  a.match(u,{record:false});
  assert.deepEqual((await a.call('monthly-ranks',undefined,p.token)).data.players,[{name:p.name,lp:20,rank:1}]);
  assert.equal((await a.call('monthly-ranks',undefined,q.token)).status,401);
  assert.equal((await a.call('monthly-ranks',undefined,r.token)).status,401);
  assert.equal((await a.call('monthly-ranks',undefined,s.token)).status,403);
 }finally{await a.close()}
});
test('Monthly ranking is bounded, returns empty honestly, and throttles repeated reads',async()=>{
 const a=await setup({monthlyRanksEnabled:true});try{
  const p=await a.player(1);
  assert.deepEqual((await a.call('monthly-ranks',undefined,p.token)).data.players,[]);
  for(let i=0;i<55;i++){
   const id=randomUUID();a.app.db.prepare('INSERT INTO users(id,name,coins,created) VALUES(?,?,0,?)').run(id,'Synthetic '+i,start);
   a.app.db.prepare('INSERT INTO credentials VALUES(?,?,?,?)').run(id,'synthetic'+i+'@example.invalid','not-a-login','player');
   a.match({id},{lp:i+1});
  }
  const data=(await a.call('monthly-ranks',undefined,p.token)).data;
  assert.equal(data.players.length,50);assert.equal(data.players[0].lp,55);assert.equal(data.players[49].lp,6);
  for(let i=0;i<28;i++)assert.equal((await a.call('monthly-ranks',undefined,p.token)).status,200);
  assert.equal((await a.call('monthly-ranks',undefined,p.token)).status,429);
 }finally{await a.close()}
});
test('A real local ranked Boxing completion enters the monthly read-only projection exactly once',async()=>{
 const a=await setup({monthlyRanksEnabled:true,fast:true,clock:Date.now});try{
  const p=await a.player(1),q=await a.player(2);
  await a.call('join',{mode:'boxing'},p.token);await a.call('join',{mode:'boxing'},q.token);
  async function waitFor(status){
   const deadline=Date.now()+5000;
   do{const s=(await a.call('state',undefined,p.token)).data;if(s.room?.status===status)return s;await new Promise(r=>setTimeout(r,25))}while(Date.now()<deadline);
   throw Error('Match did not reach '+status);
  }
  const active=await waitFor('active');
  assert.equal((await a.call('input',{action:'attack',roomId:active.room.id,requestId:randomUUID()},p.token)).data.accepted,true);
  await a.call('leave',{},q.token);await waitFor('done');
  const before=a.app.db.prepare('SELECT total_changes() n').get().n;
  assert.deepEqual((await a.call('monthly-ranks',undefined,p.token)).data.players,[{name:p.name,lp:20,rank:1}]);
  assert.deepEqual((await a.call('monthly-ranks',undefined,p.token)).data.players,[{name:p.name,lp:20,rank:1}]);
  assert.equal(a.app.db.prepare('SELECT total_changes() n').get().n,before);
  assert.equal(a.app.db.prepare('SELECT COUNT(*) n FROM match_points WHERE match_id=?').get(active.room.id).n,2);
 }finally{await a.close()}
});
