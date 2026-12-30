// Local, real-duration 4-client HTTP acceptance. Synthetic accounts/virtual ledger only.
// No network to live service, no provider, no real payment.
import {createArena} from '../server.mjs';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
const app=createArena({dbPath:':memory:',arcadeEnabled:true,registrationMode:'open',mailer:{enabled:false},payments:{enabled:false}});
await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
const sleep=n=>new Promise(r=>setTimeout(r,n));
try{
 const clients=await Promise.all(Array.from({length:4},async(_,i)=>{
  let token;async function call(path,data){const r=await fetch(base+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(3000)});const d=await r.json();assert.equal(r.ok,true,path+' '+r.status);return d;}
  const created=await call('register',{name:'Synthetic Racer '+i,email:'synthetic'+i+'@example.invalid',password:'local-fixture-only-2026!'});token=created.token;
  return {id:created.user.id,call,seq:0,index:i,accepted:0};
 }));
 for(const p of clients)await p.call('join',{mode:'racing',ruleset:'arcade-v2',track:1});
 let live;
 for(let n=0;n<100;n++){live=await clients[0].call('state');if(live.room?.status==='active')break;await sleep(100)}
 assert.equal(live.room.status,'active');assert.equal(live.room.players.length,4);
 const started=Date.now(),roomId=live.room.id;
 let final;
 while(Date.now()-started<100000){
  const states=await Promise.all(clients.map(p=>p.call('state')));
  if(states[0].room.status==='done'){final=states[0];break}
  await Promise.all(clients.map(async(p,i)=>{
   const r=states[i].room,c=r.players.find(a=>a.id===p.id),g=r.gates[Math.min(c.car.passed,8)];
   if(c.finished||c.forfeit)return;
   const goal=(g.target-1)*4;
   // Quantized steering using only server snapshot; no direct position updates.
   const error=(goal-c.car.offset)*.75-c.car.lateralSpeed*.25;
   const steering=error>.2?1:error<-.2?-1:0;
   // Brake before a gate when projected lane deviation could miss it. Do not
   // change the simulation, score, gates, or server clock; only drive inputs.
   const remaining=g.distance-c.progress;
   const alignment=Math.abs(goal-c.car.offset);
   const risky=c.car.passed<9&&remaining<Math.max(18,c.car.speed*.8)&&alignment>1.0;
   const stagger=r.elapsedMs<500*i;
   const ack=await p.call('input',{action:'drive',roomId,requestId:randomUUID(),sequence:p.seq++,steering,throttle:risky||stagger?0:1,brake:risky&&c.car.speed>9?1:0,boost:!risky&&!stagger&&alignment<1&&c.focus>=100});if(ack.accepted)p.accepted++;
  }));
  await sleep(190);
 }
 assert.ok(final,'race must reach a terminal state');assert.equal(final.room.results.length,4);
 assert.ok(final.room.players.some(p=>p.finished),'at least one actual server car finishes');
 assert.ok(final.room.players.some(p=>p.correct>0),'at least one actual checkpoint was passed correctly');
 const entries=app.db.prepare("SELECT COUNT(*) n FROM ledger WHERE reason='Match entry'").get().n;
 assert.equal(entries,4);
 assert.equal(app.db.prepare("SELECT COUNT(*) n FROM users u WHERE u.coins<>(SELECT COALESCE(SUM(delta),0) FROM ledger WHERE user_id=u.id)").get().n,0);
 for(const p of clients){const s=await p.call('state'),r=final.room.results.find(x=>x.id===p.id);assert.equal(s.user.coins,90+r.reward);assert.ok(p.accepted>0)}
 console.log(JSON.stringify({elapsedSeconds:Math.round((Date.now()-started)/1000),fourClients:true,acceptedInputs:clients.map(p=>p.accepted),results:final.room.results.map(p=>({rank:p.rank,progress:p.progress,correct:p.correct,reward:p.reward,eligible:p.eligible})),entries,ledgerBalanced:true}));
}finally{await new Promise(r=>{app.server.once('close',r);app.close()})}
