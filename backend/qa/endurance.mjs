// Local only. No production credentials, provider or public traffic.
import {createArena} from '../server.mjs';
import {setTimeout as sleep} from 'node:timers/promises';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const dir=mkdtempSync(join(tmpdir(),'arena-endurance-'));
const adminEmail='staff@example.invalid',adminInvite=randomUUID(),password=randomUUID();
const app=createArena({dbPath:join(dir,'load.sqlite'),registrationMode:'open',adminEmail,adminInvite,payments:{enabled:false}});
await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+app.server.address().port+'/api/';
let requests=0,errors=0,actions=0,completed=0;
const durations=[];
function client(){
 let cookie='';
 return async(path,body)=>{
  const start=performance.now();
  requests++;
  try{
   const res=await fetch(base+path,{headers:{cookie,'Content-Type':'application/json'},method:body?'POST':'GET',body:body&&JSON.stringify(body),signal:AbortSignal.timeout(8000)});
   cookie=res.headers.get('set-cookie')?.split(';')[0]||cookie;
   if(!res.ok)throw Error(path+' '+res.status);
   return await res.json();
  }catch(e){errors++;throw e}
  finally{durations.push(performance.now()-start)}
 };
}
try{
 const admin=client();
 await admin('admin/setup',{email:adminEmail,invite:adminInvite,password});
 const modes=['boxing','racing','sprint'],events={};
 for(const mode of modes){
  events[mode]=(await admin('admin/leagues',{title:'QA '+mode,mode,opens:new Date(Date.now()-5000),closes:new Date(Date.now()+1500000),friendly:true})).id;
  assert.ok(events[mode]);
 }
 const players=[];
 for(let i=0;i<20;i++){
  if(i===10)await sleep(61000);
  const call=client(),mode=i<4?'boxing':i<12?'racing':'sprint';
  const {user}=await call('register',{name:'QA Player '+i,email:'user'+i+'@example.invalid',password});
  players.push({call,id:user.id,mode});
 }
 const start=performance.now(),deadline=start+900000;
 console.log('20 registered player clients starting three friendly leagues');
 while(performance.now()<deadline){
  await Promise.all(players.map(async p=>{
   const {user,room}=await p.call('state');
   assert.equal(user.coins,100);assert.equal(user.lp,0);
   if(!room){await p.call('join',{mode:p.mode,eventId:events[p.mode]});return}
   assert.equal(room.friendly,true);
   if(room.status==='done'){
    assert.ok(room.results.every(r=>r.reward===0));completed++;
    await p.call('leave',{roomId:room.id});return;
   }
   if(room.status!=='active')return;
   const me=room.players.find(x=>x.id===p.id);
   if(me.finished||me.forfeit)return;
   let input;
   if(p.mode==='boxing'){
    if(room.phase==='rest')return;
    input={action:'attack'};
   }else if(p.mode==='racing'){
    const c=room.challenge;
    if(!c||me.gateAnswered===c.id)return;
    input={action:'gate',challengeId:c.id,value:c.choices.indexOf(c.target)};
   }else input={action:'step',value:room.pattern[me.stepIndex%room.pattern.length]};
   const r=await p.call('input',{...input,roomId:room.id,requestId:randomUUID()});
   if(r.accepted)actions++;
  }));
  await sleep(555);
 }
 const seconds=(performance.now()-start)/1000;
 const games=app.db.prepare("SELECT mode,COUNT(*) n FROM matches WHERE status='done' GROUP BY mode").all();
 const delta=app.db.prepare("SELECT COUNT(*) n FROM ledger WHERE reason!='Welcome bonus'").get().n;
 durations.sort((a,b)=>a-b);
 console.log(JSON.stringify({seconds,requests,errors,completed,actions,games,delta,p95ms:durations[Math.floor(durations.length*.95)]}));
 assert.ok(games.length===3&&actions>0&&completed>=20&&errors/requests<.01&&delta===0);
}finally{
 await new Promise(r=>{app.server.once('close',r);app.close()});
 rmSync(dir,{recursive:true,force:true});
}
