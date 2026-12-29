import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createArena} from '../server.mjs';
import {dailyRecoveryPoint,snapshot} from '../recovery.mjs';

const password=randomUUID(),adminEmail='ops@example.invalid',adminInvite=randomUUID();
async function site(t,dbPath=':memory:',options={}){
 const payments={enabled:true,deposit:async(id,amount)=>({id:'qa1',type:'deposit',currency:'TZS',method:'mobile',status:'pending',customer_reference:id,amount})};
 const app=createArena({dbPath,adminEmail,adminInvite,payments,registrationMode:'open',...options});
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
test('Unity access counters separate web sign-in, success, duplicate registration and refusal without personal fields',async t=>{
 const client=await site(t),a=client(),mobile=client(true),web=client();
 await a('admin/setup',{email:adminEmail,password,invite:adminInvite},201);
 await mobile('register',user,201);await mobile('logout',{});
 await mobile('register',user,409);
 await mobile('login',{...user,password:randomUUID()},401);
 await mobile('login',user);await web('login',user);
 await mobile('admin/operations',undefined,403);
 const {counters,flow}=await a('admin/operations');
 assert.deepEqual(flow,{started:0,completed:0,cancelled:0,active:0});
 assert.deepEqual(counters.map(x=>[x.kind,x.code,x.n]).sort(),[['login',200,1],['login',401,1],['register',201,1],['register',409,1]]);
 for(const row of counters){assert.deepEqual(Object.keys(row).sort(),['code','kind','latest','n']);assert.ok(Number.isInteger(row.latest))}
});
test('Operator analytics reconcile rematches and forfeits and expire a 24-hour window',async t=>{
 let now=Date.now();
 const client=await site(t,':memory:',{fast:true,clock:()=>now}),a=client(),p=client(true),q=client();
 await a('admin/setup',{email:adminEmail,password,invite:adminInvite},201);
 await p('register',user,201);await q('register',{...user,email:'second@example.invalid'},201);
 async function until(status){
  for(let i=0;i<80;i++){
   const {room}=await q('state');if(room.status===status)return room;
   await new Promise(r=>setTimeout(r,15))
  }
  assert.fail('did not reach '+status)
 }
 for(let i=1;i<=2;i++){
  await p('join',{mode:'boxing'});await q('join',{mode:'boxing'});
  await until('countdown');now+=500;
  const {id}=await until('active');
  assert.equal((await a('admin/operations')).flow.active,1);
  await q('input',{action:'attack',roomId:id,requestId:randomUUID()});
  await p('leave',{roomId:id,detach:true});await until('done');
  const ops=await a('admin/operations');
  assert.deepEqual(ops.flow,{started:i,completed:i,cancelled:0,active:0});
  assert.deepEqual(ops.audience,{players:2,repeatPlayers:i===2?2:0});
  assert.equal(ops.counters.find(x=>x.kind==='forfeit').n,i);
 }
 now+=86460000;
 await a('login',{email:adminEmail,password});
 const end=await a('admin/operations');
 assert.equal(end.flow.started,0);assert.equal(end.counters.length,0);
 assert.equal(end.audience.players,0);
});
