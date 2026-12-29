// No external network or production data. Run with Node 24.
import assert from 'node:assert/strict';
import {setTimeout as pause} from 'node:timers/promises';
import {createArena} from '../server.mjs';
const adminEmail='qa@example.invalid',adminInvite=crypto.randomUUID();
const arena=createArena({adminEmail,adminInvite,dbPath:':memory:',registrationMode:'open'});
await new Promise(resolve=>arena.server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+arena.server.address().port+'/api/';
const started=Date.now();
try{
 const players=await Promise.all(Array.from({length:10},async(_,i)=>{
  let token;
  async function call(path,body){
   const r=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body&&JSON.stringify(body)});
   assert.ok(r.ok,path+' '+r.status);
   return r.json();
  }
  const p=await call('register',{name:'Runner '+i,email:'runner'+i+'@example.invalid',password:crypto.randomUUID()});
  token=p.token;
  return {id:p.user.id,mode:i<4?'racing':i<6?'boxing':'sprint',call};
 }));
 await Promise.all(players.map(p=>p.call('join',{mode:p.mode})));
 const rooms=new Set();
 let simultaneous=false;
 while(players.some(p=>!p.done)){
  assert.ok(Date.now()-started<200000,'matches timed out');
  await Promise.all(players.filter(p=>!p.done).map(async p=>{
   const {room,user}=await p.call('state');
   assert.equal(room.mode,p.mode);
   assert.deepEqual(room.players.map(x=>x.id).sort(),players.filter(x=>x.mode===p.mode).map(x=>x.id).sort());
   rooms.add(room.id);
   if(room.status==='done'){
    const result=room.results.find(x=>x.id===p.id);
    assert.equal(user.coins,90+result.reward);
    assert.ok(p.accepted);
    p.done=true;
    return;
   }
   if(room.status!=='active')return;
   const me=room.players.find(x=>x.id===p.id);
   let input;
   if(p.mode==='racing'){
    const c=room.challenge;
    if(!c||p.gate===c.id)return;
    p.gate=c.id;input={action:'gate',challengeId:c.id,value:c.choices.indexOf(c.target)};
   }else if(p.mode==='boxing')input={action:'attack'};
   else input={action:'step',value:room.pattern[me.stepIndex%room.pattern.length]};
   const response=await p.call('input',{roomId:room.id,requestId:crypto.randomUUID(),...input});
   if(response.accepted)p.accepted=true;
  }));
  if(!simultaneous&&players.every(p=>p.accepted&&!p.done)){simultaneous=true;console.log('10 active players across '+rooms.size+' rooms')}
  await pause(550);
 }
 assert.ok(simultaneous);
 assert.equal(rooms.size,3);
 assert.equal(arena.db.prepare("SELECT COUNT(*) n FROM ledger WHERE reason='Match entry'").get().n,10);
 assert.equal(arena.db.prepare("SELECT COUNT(*) n FROM matches WHERE status='done'").get().n,3);
 const setup=await fetch(base+'admin/setup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:adminEmail,invite:adminInvite,password:crypto.randomUUID()})});
 assert.equal(setup.status,201);
 const ops=await (await fetch(base+'admin/operations',{headers:{cookie:setup.headers.get('set-cookie').split(';')[0]}})).json();
 assert.deepEqual(ops.flow,{started:3,completed:3,cancelled:0,active:0});
 assert.deepEqual(ops.audience,{players:10,repeatPlayers:0});
 assert.deepEqual(Object.fromEntries(ops.games.map(g=>[g.mode,g.games])),{racing:1,sprint:1,boxing:1});
 console.log('Admin analytics checked against completed rooms',JSON.stringify(ops.audience),JSON.stringify(ops.games));
 console.log('PASS • 3 results, 10 reconciled balances, '+Math.round((Date.now()-started)/1000)+'s');
}finally{arena.close()}
