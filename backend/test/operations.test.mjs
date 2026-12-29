import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createArena} from '../server.mjs';
import {dailyRecoveryPoint,snapshot} from '../recovery.mjs';

const password=randomUUID(),adminEmail='ops@example.invalid',adminInvite=randomUUID();
async function site(t,dbPath=':memory:'){
 const payments={enabled:true,deposit:async(id,amount)=>({id:'qa1',type:'deposit',currency:'TZS',method:'mobile',status:'pending',customer_reference:id,amount})};
 const app=createArena({dbPath,adminEmail,adminInvite,payments,registrationMode:'open'});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>{app.server.once('close',r);app.close()}));
 return function client(unity=false){
  let cookie='';
  return async(path,body,status=200)=>{
   const res=await fetch('http://127.0.0.1:'+app.server.address().port+'/api/'+path,{method:body?'POST':'GET',headers:{cookie,'User-Agent':unity?'UnityPlayer/6000.0.85f2 (UnityWebRequest)':'Browser QA','Content-Type':'application/json'},body:body&&JSON.stringify(body)});
   cookie=res.headers.get('set-cookie')?.split(';')[0]??cookie;
   assert.equal(res.status,status,path);return res.json();
  }
 };
}
const user={name:'Amani',email:'amani@example.invalid',password};
test('Unity idle snapshots omit room, preserve active membership and accept stale empty exit only while idle',async t=>{
 const client=await site(t),u=client(true),web=client();
 assert.ok(!Object.hasOwn(await u('register',user,201),'room'));
 assert.equal((await web('login',user)).room,null);
 await u('logout',{});
 assert.ok(!Object.hasOwn(await u('login',user),'room'));
 assert.ok(!Object.hasOwn(await u('state'),'room'));
 assert.ok(!Object.hasOwn(await u('leave',{roomId:'',waitingOnly:true}),'room'));
 for(const mode of ['racing','boxing','sprint']){
  const {room}=await u('join',{mode});assert.ok(room.id);
  await u('leave',{roomId:'',waitingOnly:true},409);
  assert.equal((await u('state')).room.id,room.id);
  assert.ok(!Object.hasOwn(await u('leave',{roomId:room.id,waitingOnly:true}),'room'));
 }
 assert.equal((await web('state')).user.coins,100);
});
test('Helpdesk binds orders to player, supports deduplication, review, closure and audit without crediting AC',async t=>{
 const client=await site(t),a=client(),p=client(),q=client();
 await a('admin/setup',{email:adminEmail,password,invite:adminInvite},201);
 await p('register',user,201);await q('register',{...user,email:'other@example.invalid'},201);
 const order=await p('payments/start',{requestId:randomUUID(),phone:'255712345678',pack:'small'},202);
 const issue={topic:'payment',orderId:order.id};
 await q('support',issue,400);await q('admin/operations',undefined,403);
 const {id}=await p('support',issue,201);assert.equal((await p('support',issue)).id,id);
 assert.equal((await q('support')).tickets.length,0);
 const ops=await a('admin/operations');assert.equal(ops.tickets[0].id,id);assert.equal(ops.audience.repeatPlayers,0);
 await a('admin/support',{id,status:'closed'},409);
 await a('admin/support',{id,status:'review'});await a('admin/support',{id,status:'closed'});
 assert.equal((await p('support')).tickets[0].status,'closed');
 assert.equal((await p('payments/packs')).balance,100);
 assert.equal((await a('admin/audit')).events.filter(x=>x.action.startsWith('support-')).length,2);
});
test('Verified recovery rotation keeps three daily copies and restores into another isolated service',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'rc6-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const db=join(dir,'arena.sqlite'),client=await site(t,db),p=client();
 await p('register',user,201);await p('support',{topic:'access'},201);
 for(const n of [1,2,3,4])assert.ok(await dailyRecoveryPoint(db,'2026-12-0'+n));
 assert.equal(await dailyRecoveryPoint(db,'2026-12-04'),false);
 const points=join(dir,'recovery-points');assert.equal(readdirSync(points).length,3);
 const fresh=join(dir,'restored.sqlite');await snapshot(join(points,'arena-2026-12-04.sqlite'),fresh,true);
 const restored=await site(t,fresh),r=restored();
 assert.equal((await r('login',user)).user.coins,100);
 assert.equal((await r('support')).tickets.length,1);
});
