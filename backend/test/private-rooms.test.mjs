import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createArena} from '../server.mjs';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function setup(options={}){
 const app=createArena({dbPath:':memory:',registrationMode:'open',payments:{enabled:false},mailer:{enabled:false},...options});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;
 async function call(path,data,token){
  const res=await fetch(base+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:data===undefined?undefined:JSON.stringify(data)});
  return {status:res.status,data:await res.json()};
 }
 async function player(n){
  const r=await call('register',{name:'Private Fixture '+n,email:'private'+n+'@example.invalid',password:'test-only-password-2026'});
  assert.equal(r.status,201);return {id:r.data.user.id,token:r.data.token};
 }
 return {app,call,player,close:()=>new Promise(r=>{app.server.once('close',r);app.close()})};
}
test('Private rooms are off by default, unauthenticated and disabled attempts cannot create rooms or charge',async()=>{
 const a=await setup();try{
 const p=await a.player(1);
 assert.equal((await a.call('health')).data.features.privateRooms,false);
 assert.equal((await a.call('private-room/create',{mode:'boxing'})).status,401);
 assert.equal((await a.call('private-room/create',{mode:'boxing'},p.token)).status,503);
 assert.equal((await a.call('private-room/join',{code:'a'.repeat(32)},p.token)).status,503);
 assert.equal(a.app.rooms.size,0);assert.equal((await a.call('state',undefined,p.token)).data.user.coins,100);
 }finally{await a.close()}
});
test('Private boxing invitation is owner-only, cannot mix with ranked rooms, and scores no AC/XP/LP',async()=>{
 let now=Date.now();const a=await setup({privateRoomsEnabled:true,fast:true,clock:()=>now});try{
 const host=await a.player(1),guest=await a.player(2),other=await a.player(3),stranger=await a.player(4);
 assert.equal((await a.call('health')).data.features.privateRooms,true);
 assert.equal((await a.call('private-room/create',{mode:'racing'},host.token)).status,503);
 const created=(await a.call('private-room/create',{mode:'boxing'},host.token)).data;
 const r=created.room,code=r.privateInvite;assert.match(code,/^[a-f0-9]{32}$/);assert.equal(r.privateRoom,true);assert.equal(r.friendly,true);
 const duplicate=(await a.call('private-room/create',{mode:'boxing'},host.token)).data.room;assert.equal(duplicate.id,r.id);assert.equal(duplicate.privateInvite,code);
 assert.equal((await a.call('state',undefined,stranger.token)).data.room,null);
 assert.equal((await a.call('private-room/join',{code:'0'.repeat(32)},stranger.token)).status,404);
 assert.equal((await a.call('join',{mode:'boxing'},host.token)).status,409);
 const ranked=(await a.call('join',{mode:'boxing'},other.token)).data.room;assert.notEqual(ranked.id,r.id);assert.equal(ranked.friendly,false);
 const joined=(await a.call('private-room/join',{code:code.toUpperCase()},guest.token)).data.room;
 assert.equal(joined.id,r.id);assert.equal(joined.privateInvite,undefined);assert.equal(joined.privateRoom,true);
 assert.equal((await a.call('private-room/join',{code},guest.token)).data.room.id,r.id);
 assert.equal((await a.call('private-room/join',{code},other.token)).status,409);
 assert.equal((await a.call('private-room/join',{code},stranger.token)).status,409);
 await wait(100);now+=501;await wait(100);
 const live=(await a.call('state',undefined,host.token)).data;assert.equal(live.room.status,'active');assert.equal(live.room.privateInvite,undefined);assert.equal(live.user.coins,100);
 assert.equal((await a.call('private-room/join',{code},stranger.token)).status,404);
 assert.equal((await a.call('input',{action:'attack',roomId:r.id,requestId:randomUUID()},other.token)).status,409);
 assert.equal((await a.call('input',{action:'attack',roomId:r.id,requestId:randomUUID()},host.token)).data.accepted,true);
 await a.call('leave',{roomId:r.id,detach:true},guest.token);await wait(100);
 const done=(await a.call('state',undefined,host.token)).data;assert.equal(done.room.status,'done');assert.equal(done.room.privateInvite,undefined);
 assert.ok(done.room.results.every(x=>x.reward===0));assert.equal(done.user.coins,100);assert.equal(done.user.xp,0);assert.equal(done.user.lp,0);
 assert.equal(a.app.db.prepare('SELECT COUNT(*) n FROM entries WHERE match_id=? AND fee=0 AND reward=0').get(r.id).n,2);
 assert.equal(a.app.db.prepare('SELECT SUM(lp) n FROM match_points WHERE match_id=?').get(r.id).n,0);
 assert.equal(a.app.db.prepare("SELECT COUNT(*) n FROM ledger WHERE reason IN ('Match entry','Match reward')").get().n,0);
 const guestAfter=(await a.call('state',undefined,guest.token)).data;assert.equal(guestAfter.user.coins,100);assert.equal(guestAfter.user.lp,0);
 }finally{await a.close()}
});
test('Host departure and expiry close only that private waiting room, revoke code, notify guest and charge nothing',async()=>{
 let now=Date.now();const a=await setup({privateRoomsEnabled:true,clock:()=>now});try{
 const h=await a.player(1),g=await a.player(2),q=await a.player(3);
 let r=(await a.call('private-room/create',{mode:'sprint'},h.token)).data.room;
 await a.call('private-room/join',{code:r.privateInvite},g.token);
 await a.call('leave',{roomId:r.id,waitingOnly:true},h.token);
 const gState=(await a.call('state',undefined,g.token)).data;assert.equal(gState.room,null);assert.equal(gState.queueNotice.reason,'private_closed');
 assert.equal((await a.call('private-room/join',{code:r.privateInvite},q.token)).status,404);
 const next=(await a.call('private-room/create',{mode:'sprint'},h.token)).data.room;assert.notEqual(next.privateInvite,r.privateInvite);
 await a.call('private-room/join',{code:next.privateInvite},g.token);
 now+=600001;
 const after=(await a.call('state',undefined,h.token)).data;assert.equal(after.room,null);assert.equal(after.queueNotice.reason,'private_expired');
 assert.equal((await a.call('state',undefined,g.token)).data.queueNotice.reason,'private_expired');
 assert.equal((await a.call('private-room/join',{code:next.privateInvite},q.token)).status,404);
 assert.equal(a.app.db.prepare('SELECT COUNT(*) n FROM entries').get().n,0);assert.equal(after.user.coins,100);
 }finally{await a.close()}
});
test('Private invitations have a bounded attempt rate; expired host cannot be resurrected by a new guest',async()=>{
 let now=Date.now();const a=await setup({privateRoomsEnabled:true,arcadeEnabled:true,clock:()=>now});try{
 const h=await a.player(1),g=await a.player(2),q=await a.player(3);
 const r=(await a.call('private-room/create',{mode:'racing',track:1},h.token)).data.room;
 assert.equal(r.ruleset,'arcade-v2');assert.equal(r.track,1);assert.equal(r.privateRoom,true);
 await a.call('private-room/join',{code:r.privateInvite},g.token);
 now+=20001;
 assert.equal((await a.call('private-room/join',{code:r.privateInvite},q.token)).status,404);
 assert.equal((await a.call('state',undefined,g.token)).data.queueNotice.reason,'private_closed');
 for(let i=0;i<11;i++)assert.equal((await a.call('private-room/join',{code:'0'.repeat(32)},q.token)).status,404);
 assert.equal((await a.call('private-room/join',{code:'0'.repeat(32)},q.token)).status,429);
 assert.equal(a.app.db.prepare('SELECT COUNT(*) n FROM entries').get().n,0);
 }finally{await a.close()}
});
