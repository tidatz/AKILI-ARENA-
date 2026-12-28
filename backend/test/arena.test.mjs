import test from 'node:test';
import assert from 'node:assert/strict';
import {createArena} from '../server.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function setup(fast=true){
 const app=createArena({dbPath:':memory:',fast});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;
 let count=0;
 async function create(name='Player '+(++count)){
   let cookie='';async function request(path,body,method=body===undefined?'GET':'POST'){
     const res=await fetch(base+'/api/'+path,{method,headers:{'Content-Type':'application/json',cookie},body:method==='POST'?JSON.stringify(body||{}):undefined});
     const c=res.headers.get('set-cookie');if(c)cookie=c.split(';')[0];
     return {status:res.status,data:await res.json()};
   }
   const initial=await request('auth',{name});assert.equal(initial.status,201);return {request,id:initial.data.user.id};
 }
 return {app,base,create,close:()=>new Promise(r=>{app.server.once('close',r);app.close()})};
}
async function waitFor(player,predicate,limit=5000){
 const end=Date.now()+limit;while(Date.now()<end){const s=(await player.request('state')).data;if(predicate(s))return s;await sleep(30)}throw new Error('timed out')
}
test('Guest wallet, idempotent daily bonus, secure ownership, cosmetics',async()=>{
 const a=await setup();try{
 const p=await a.create();assert.equal((await p.request('state')).data.user.coins,100);
 assert.equal((await p.request('daily',{})).data.user.coins,120);
 assert.equal((await p.request('daily',{})).data.user.coins,120);
 assert.equal((await p.request('equip',{item:'gold'})).status,403);
 assert.equal((await p.request('buy',{item:'ember'})).data.user.coins,80);
 assert.equal((await p.request('buy',{item:'ember'})).data.user.coins,80);
 assert.equal((await p.request('equip',{item:'ember'})).data.user.skin,'ember');
 assert.equal((await fetch(a.base+'/api/state')).status,401);
 assert.equal((await fetch(a.base+'/api/admin/metrics')).status,403);
 }finally{await a.close()}
});
test('One racer cannot start, no fee for leaving before match',async()=>{
 const a=await setup();try{const p=await a.create();let s=(await p.request('join',{mode:'racing'})).data;assert.equal(s.room.status,'waiting');await sleep(260);s=(await p.request('state')).data;assert.equal(s.room.status,'waiting');assert.equal(s.user.coins,100);const leave=(await p.request('leave',{})).data;assert.equal(leave.room,null);assert.equal(leave.user.coins,100)}finally{await a.close()}
});
test('Four real clients: Speed Racing, only one gate answer, fee and ranked coin settlement',async()=>{
 const a=await setup();try{const ps=await Promise.all([a.create(),a.create(),a.create(),a.create()]);for(const p of ps)await p.request('join',{mode:'racing'});
 let s=await waitFor(ps[0],s=>s.room?.status==='active');assert.equal(s.user.coins,90);assert.equal(s.room.players.length,4);
 let ch=s.room.challenge;let right=ch.choices.indexOf(ch.target);
 const first=await ps[0].request('input',{action:'gate',value:right});assert.equal(first.data.accepted,true);
 const dup=await ps[0].request('input',{action:'gate',value:right});assert.equal(dup.data.accepted,false);
 await waitFor(ps[0],s=>s.room?.status==='done');
 for(const p of ps){let q=(await p.request('state')).data;const own=q.room.results.find(x=>x.id===p.id);assert.equal(q.user.coins,90+own.reward);assert.equal(q.room.results.length,4)}
 const db=a.app.db;assert.equal(db.prepare("SELECT COUNT(*) n FROM ledger WHERE reason='Match entry'").get().n,4);
 }finally{await a.close()}
});
test('Mind Boxing: actual 1v1, server validates damage and counter opportunities',async()=>{
 const a=await setup();try{const [p,q]=await Promise.all([a.create(),a.create()]);await p.request('join',{mode:'boxing'});await q.request('join',{mode:'boxing'});
 await waitFor(p,s=>s.room?.status==='active');
 assert.equal((await p.request('input',{action:'counter'})).data.accepted,false);
 assert.equal((await p.request('input',{action:'attack'})).data.accepted,true);
 let state=(await p.request('state')).data;assert.equal(state.room.players.find(x=>x.id===q.id).health,93);
 await q.request('leave',{});
 let done=await waitFor(p,s=>s.room?.status==='done');assert.equal(done.room.results[0].id,p.id);assert.equal(done.user.coins,110);
 assert.equal((await q.request('state')).data.user.coins,90);
 }finally{await a.close()}
});
test('Sprint Battle: four clients, valid rhythm step, no free boost',async()=>{
 const a=await setup();try{const ps=await Promise.all([a.create(),a.create(),a.create(),a.create()]);for(const p of ps)await p.request('join',{mode:'sprint'});
 await waitFor(ps[0],s=>s.room?.status==='active');
 assert.equal((await ps[0].request('input',{action:'boost'})).data.accepted,false);
 assert.equal((await ps[0].request('input',{action:'step',value:'L'})).data.accepted,true);
 let s=(await ps[0].request('state')).data;assert.equal(s.room.players.find(p=>p.id===ps[0].id).stepIndex,1);
 await waitFor(ps[0],s=>s.room?.status==='done');
 let q=(await ps[0].request('history')).data;assert.equal(q.matches[0].mode,'sprint');
 }finally{await a.close()}
});
test('Server restart refunds interrupted active match once',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'arena-test-')),file=join(directory,'arena.db');
 const first=createArena({dbPath:file,fast:true});
 await new Promise(r=>first.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+first.server.address().port;
 async function p(name){let response=await fetch(base+'/api/auth',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name})});let cookie=response.headers.get('set-cookie').split(';')[0],data=await response.json();await fetch(base+'/api/join',{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify({mode:'boxing'})});return data.user.id}
 const ids=await Promise.all([p('Athlete A'),p('Athlete B')]);await sleep(450);assert.equal(first.db.prepare('SELECT coins FROM users WHERE id=?').get(ids[0]).coins,90);
 await new Promise(r=>{first.server.once('close',r);first.close()});
 const next=createArena({dbPath:file});assert.equal(next.db.prepare('SELECT coins FROM users WHERE id=?').get(ids[0]).coins,100);assert.equal(next.db.prepare("SELECT COUNT(*) n FROM ledger WHERE reason='Server interruption refund'").get().n,2);next.db.close();rmSync(directory,{recursive:true,force:true});
});
test('Static shell and public assets served; SSE state is authenticated',async()=>{
 const a=await setup();try{
 const home=await fetch(a.base+'/');assert.equal(home.status,200);assert.match(await home.text(),/AKILI ARENA/);
 const mod=await fetch(a.base+'/admin.js');assert.equal(mod.status,200);assert.match(mod.headers.get('content-type'),/javascript/);
 assert.equal((await fetch(a.base+'/api/events')).status,401);
 const res=await fetch(a.base+'/api/auth',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:'SSE Player'})});
 const cookie=res.headers.get('set-cookie').split(';')[0];
 const stream=await fetch(a.base+'/api/events',{headers:{cookie}});
 assert.equal(stream.status,200);assert.match(stream.headers.get('content-type'),/text\/event-stream/);
 const reader=stream.body.getReader();let chunk=await reader.read();assert.match(new TextDecoder().decode(chunk.value),/"name":"SSE Player"/);
 await fetch(a.base+'/api/join',{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify({mode:'sprint'})});
 let found=false;for(let i=0;i<15&&!found;i++){chunk=await reader.read();found=new TextDecoder().decode(chunk.value).includes('"mode":"sprint"')}
 assert.equal(found,true);await reader.cancel();
 }finally{await a.close()}
});
