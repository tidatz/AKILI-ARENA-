import assert from 'node:assert/strict';
import {createArena} from '../server.mjs';
import {snapshot} from '../recovery.mjs';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as wait} from 'node:timers/promises';

const dir=mkdtempSync(join(tmpdir(),'arena-reconnect-'));
const file=join(dir,'arena.sqlite'),copy=join(dir,'backup.sqlite'),restored=join(dir,'restored.sqlite');
const app=createArena({dbPath:file,registrationMode:'open',payments:{enabled:false}});
const listen=async a=>{await new Promise(r=>a.server.listen(0,'127.0.0.1',r));return 'http://127.0.0.1:'+a.server.address().port+'/api/'};
const close=a=>new Promise(r=>{a.server.once('close',r);a.close()});
const base=await listen(app);
let recovered;
try{
 const players=[];
 for(let i=0;i<10;i++){
  const email='test'+i+'@example.invalid',password=randomUUID();
  let token;
  const call=async(path,data,status=200,url=base)=>{
   const res=await fetch(url+path,{method:data?'POST':'GET',body:data&&JSON.stringify(data),headers:{'Content-Type':'application/json',Authorization:'Bearer '+token}});
   assert.equal(res.status,status,path);
   return res.json();
  };
  const {user,token:session}=await call('register',{email,password,name:'Runner '+i},201);
  token=session;
  players.push({call,id:user.id,token,email,password,mode:i<4?'sprint':i<6?'boxing':'racing'});
 }
 await Promise.all(players.map(async p=>{
  p.room=(await p.call('join',{mode:p.mode})).room.id;
  const stream=await fetch(base+'events',{headers:{Authorization:'Bearer '+p.token}});
  p.reader=stream.body.getReader();
  await p.reader.read();
 }));
 await wait(5900);
 await Promise.all(players.map(async(p,i)=>{
   const {room}=await p.call('state');
   assert.equal(room.status,'active');
   const input=room.mode==='boxing'?{action:'attack'}:room.mode==='sprint'?{action:'step',value:room.pattern[0]}:{action:'gate',challengeId:room.challenge.id,value:room.challenge.choices.indexOf(room.challenge.target)};
   assert.ok((await p.call('input',{...input,roomId:p.room,requestId:randomUUID()})).accepted);
   await p.reader.cancel();
   // Each user stops all requests and reconnects over a new stream.
   await wait(1200+i*850);
   const stream=await fetch(base+'events',{headers:{Authorization:'Bearer '+p.token}});
   const reader=stream.body.getReader();
   const first=new TextDecoder().decode((await reader.read()).value);
   assert.ok(first.includes(p.room));await reader.cancel();
   const again=await p.call('join',{mode:p.mode});
   assert.equal(again.user.coins,90);assert.equal(again.room.id,p.room);
 }));
 console.log('10 disconnects and 10 reconnects to the same matches');
 await players[5].call('leave',{roomId:players[5].room,detach:true});
 const limit=Date.now()+85000;
 while(app.db.prepare("SELECT COUNT(*) n FROM matches WHERE status='active'").get().n){
  assert.ok(Date.now()<limit);
  await Promise.all(players.map(p=>p.call('state')));
  await wait(1500);
 }
 for(const p of players){
  const {matches,wallet,profile}=await p.call('account/data');
  assert.equal(matches.length,1);assert.equal(wallet.filter(l=>l.reason==='Match entry').length,1);
  assert.equal(profile.coins,90+matches[0].reward);
 }
 console.log('3 completed matches, all 10 histories and balances reconciled');
 await snapshot(file,copy);await snapshot(copy,restored,true);
 recovered=createArena({dbPath:restored,payments:{enabled:false}});
 const url=await listen(recovered);
 for(const table of ['users','matches','entries','ledger','orders','match_points']){
  const read=a=>a.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all();
  assert.deepEqual(read(recovered),read(app));
 }
 const first=players[0];
 await first.call('state',undefined,401,url);
 const back=await first.call('login',{email:first.email,password:first.password},200,url);
 assert.equal(back.user.id,first.id);
 console.log('PASS restored copy on a separate server, records equal, old session revoked, fresh login OK');
}finally{
 if(recovered)await close(recovered);await close(app);
 rmSync(dir,{recursive:true,force:true});
}
