import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {createArena} from '../server.mjs';
import {Abliner,verifyWebhook} from '../abliner.mjs';
const pw='a-long-test-password-42',invite='test-invite-that-is-longer-than-32-characters',email='admin@example.invalid',secret='test-signing-secret';
test('Admin cannot be claimed via public registration; secure bootstrap is one-time; player denied',async()=>{
 const app=createArena({dbPath:':memory:',adminEmail:email,adminInvite:invite});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 async function call(path,data,token,cookie){const r=await fetch(base+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(cookie?{cookie}:{})},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}}
 try{
 assert.equal((await call('register',{name:'Claimant',email,password:pw})).status,403);
 assert.equal((await call('admin/setup',{email,password:pw,invite:'wrong'})).status,403);
 const admin=await call('admin/setup',{email,password:pw,invite});assert.equal(admin.status,201);
 assert.equal((await call('admin/setup',{email,password:pw,invite})).status,409);
 assert.equal((await call('admin/metrics',undefined,undefined,admin.cookie)).status,200);
 const p=await call('register',{name:'Player One',email:'p@example.invalid',password:pw});assert.equal(p.status,201);
 assert.equal((await call('admin/metrics',undefined,p.data.token)).status,403);
 assert.equal((await call('admin/invites',{email:'join@example.test'},undefined,admin.cookie)).status,409);
 assert.equal((await call('health')).data.setupAvailable,false);
 const login=await call('login',{email:'P@EXAMPLE.INVALID',password:pw});
 assert.equal(login.status,200);assert.equal(login.data.user.id,p.data.user.id);assert.equal(login.data.user.coins,100);
 assert.equal((await call('state',undefined,p.data.token)).data.user.coins,100);
 assert.equal((await call('payments/start',{pack:'small'},p.data.token)).status,503);
 assert.equal((await call('login',{email:'p@example.invalid',password:'wrong-password-long'})).status,401);
 assert.equal((await call('login',{email:'p@example.invalid',password:pw})).status,200);
 }finally{await new Promise(r=>{app.server.once('close',r);app.close()})}
});
test('Abliner outgoing signature and webhook freshness are validated (mock only)',async()=>{
 let sent;
 const adapter=new Abliner({key:'not-real',secret,callback:'https://example.invalid/api/webhooks/abliner',enabled:true,fetcher:async(url,opts)=>{sent={url,opts};return new Response(JSON.stringify({status:'success',data:{id:'test'}}))}});
 await adapter.deposit('AC-test',1000,'255712345678');
 assert.equal(sent.url,'https://abliner.net/api/v1/deposits');assert.equal(sent.opts.headers['Idempotency-Key'],'AC-test');
 const stamp=sent.opts.headers['x-abliner-timestamp'],raw=Buffer.from(sent.opts.body),sig=createHmac('sha256',secret).update(stamp+'.').update(raw).digest('hex');
 assert.equal(sig,sent.opts.headers['x-abliner-signature']);
 assert.equal(verifyWebhook({'x-webhook-timestamp':stamp,'x-webhook-signature':sig},raw,secret),true);
 assert.equal(verifyWebhook({'x-webhook-timestamp':stamp,'x-webhook-signature':sig},Buffer.from('tampered'),secret),false);
 assert.equal(verifyWebhook({'x-webhook-timestamp':stamp,'x-webhook-signature':sig},raw,secret,Date.now()+301000),false);
});
test('League event creation is admin-only and players can join an open event',async()=>{
 const app=createArena({dbPath:':memory:',adminEmail:email,adminInvite:invite});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 const call=async(path,data,token,cookie)=>{const r=await fetch(base+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(cookie?{cookie}:{})},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
 try{
 const admin=await call('admin/setup',{email,password:pw,invite});const p=await call('register',{name:'League Player',email:'league@example.invalid',password:pw});const t=p.data.token;
 const schedule={title:'Arena League',mode:'boxing',opens:new Date(Date.now()-60000).toISOString(),closes:new Date(Date.now()+60000).toISOString()};
 assert.equal((await call('admin/leagues',schedule,t)).status,403);
 const e=await call('admin/leagues',schedule,undefined,admin.cookie);assert.equal(e.status,201);
 assert.equal((await call('leagues',undefined,t)).data.events[0].id,e.data.id);
 assert.equal((await call('join',{mode:'sprint',eventId:e.data.id},t)).status,409);
 const joined=await call('join',{mode:'boxing',eventId:e.data.id},t);assert.equal(joined.status,200);assert.equal(joined.data.room.eventId,e.data.id);
 }finally{await new Promise(r=>{app.server.once('close',r);app.close()})}
});
test('Payment credit requires signed matching final event and is idempotent (mock only)',async()=>{
 const adapter={enabled:true,secret,deposit:async(id,amount)=>({id:'provider-mock-1',type:'deposit',method:'mobile',status:'pending',currency:'TZS',amount,customer_reference:id}),lookup:async()=>null};
 const app=createArena({dbPath:':memory:',payments:adapter});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 const request=async(path,data,token)=>{const r=await fetch(base+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,data:await r.json()}};
 try{
 const p=await request('register',{name:'Payment Player',email:'pay@example.invalid',password:pw});const token=p.data.token;
 const order=await request('payments/start',{pack:'small',phone:'255712345678',requestId:'mock-order-test-12345'},token);assert.equal(order.status,202);assert.equal((await request('state',undefined,token)).data.user.coins,100);
 const other=(await request('register',{name:'Second Player',email:'other@example.invalid',password:pw})).data.token;
 assert.equal((await request('payments/packs',undefined,other)).data.pending,null);
 assert.equal((await request('payments/status?id='+order.data.id,undefined,other)).status,404);
 const receipt=(await request('payments/packs',undefined,token)).data;
 assert.equal(receipt.pending.id,order.data.id);
 assert.equal(receipt.balance,100);
 assert.equal(JSON.stringify(receipt).includes('255712345678'),false);
 const retry={pack:'small',phone:'255712345678',requestId:'mock-order-test-12345'};
 assert.equal((await request('payments/start',retry,token)).data.id,order.data.id);
 assert.equal((await request('payments/start',{...retry,requestId:'mock-order-test-12346'},token)).status,409);
 assert.equal((await request('payments/start',{...retry,expectedAmount:900},token)).status,409);
 const data={id:'provider-mock-1',type:'deposit',method:'mobile',amount:1000,currency:'TZS',customer_reference:order.data.id,status:'completed'};
 const send=async(body)=>{const raw=JSON.stringify(body),stamp=String(Math.floor(Date.now()/1000)),signature=createHmac('sha256',secret).update(stamp+'.'+raw).digest('hex');return fetch(base+'/api/webhooks/abliner',{method:'POST',headers:{'Content-Type':'application/json','x-webhook-timestamp':stamp,'x-webhook-signature':signature},body:raw})};
 assert.equal((await send({id:'evt-wrong',event:'transaction.completed',data:{...data,amount:2000}})).status,409);
 const event={id:'evt-good',event:'transaction.completed',data};
 assert.equal((await send(event)).status,200);assert.equal((await send(event)).status,200);
 assert.equal((await request('state',undefined,token)).data.user.coins,200);
 assert.equal((await request('payments/packs',undefined,token)).data.pending,null);
 assert.equal((await request('payments/packs',undefined,token)).data.last.status,'completed');
 }finally{await new Promise(r=>{app.server.once('close',r);app.close()})}
});

test('Password change rotates every existing bearer session and closes the old authenticated SSE stream',async()=>{
 const app=createArena({dbPath:':memory:'});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 const call=async(path,data,token)=>{const res=await fetch(base+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{'content-type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:data===undefined?undefined:JSON.stringify(data)});return {status:res.status,data:await res.json()}};
 let reader;
 try{
   const address='rotate@example.invalid',next='new-long-password-42';
   const first=await call('register',{name:'Secure Player',email:address,password:pw});assert.equal(first.status,201);
   const second=await call('login',{email:address,password:pw});assert.equal(second.status,200);
   const response=await fetch(base+'/api/events',{headers:{Authorization:'Bearer '+second.data.token}});
   reader=response.body.getReader();assert.equal((await reader.read()).done,false);
   assert.equal((await call('account/password',{currentPassword:'incorrect-long-123',newPassword:next},first.data.token)).status,400);
   const changed=await call('account/password',{currentPassword:pw,newPassword:next},first.data.token);assert.equal(changed.status,200);assert.ok(changed.data.token);
   assert.equal((await call('state',undefined,first.data.token)).status,401);assert.equal((await call('state',undefined,second.data.token)).status,401);
   assert.equal((await call('state',undefined,changed.data.token)).data.user.coins,100);
   assert.equal((await call('login',{email:address,password:pw})).status,401);assert.equal((await call('login',{email:address,password:next})).status,200);
   const closed=await Promise.race([(async()=>{for(;;){if((await reader.read()).done)return true}})(),new Promise(r=>setTimeout(()=>r(false),1500))]);assert.equal(closed,true);
 }finally{if(reader)await reader.cancel().catch(()=>{});await new Promise(r=>{app.server.once('close',r);app.close()})}
});
test('Admin moderation is audited, revokes player access, preserves wallet, and supports restoration',async()=>{
 const app=createArena({dbPath:':memory:',adminEmail:email,adminInvite:invite});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 const call=async(path,data,token,cookie)=>{const r=await fetch(base+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(cookie?{cookie}:{})},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
 try{
   const a=await call('admin/setup',{email,password:pw,invite});const p=await call('register',{name:'Moderated Player',email:'moderated@example.invalid',password:pw});const t=p.data.token,id=p.data.user.id;
   const data={id,suspend:true,reason:'Verified rule violation'};
   assert.equal((await call('admin/moderate',data,t)).status,403);
   assert.equal((await call('admin/moderate',data,undefined,a.cookie)).status,200);
   assert.equal((await call('state',undefined,t)).status,401);
   assert.equal((await call('login',{email:'moderated@example.invalid',password:pw})).status,401);
   const report=await call('admin/players',undefined,undefined,a.cookie);assert.equal(report.data.players[0].status,'suspended');assert.equal(report.data.players[0].coins,100);
   assert.equal((await call('admin/audit',undefined,undefined,a.cookie)).data.events[0].action,'suspend');
   assert.equal((await call('admin/moderate',{id,suspend:false,reason:'Appeal resolved'},undefined,a.cookie)).status,200);
   const restored=await call('login',{email:'moderated@example.invalid',password:pw});assert.equal(restored.status,200);assert.equal(restored.data.user.coins,100);
   assert.deepEqual((await call('admin/audit',undefined,undefined,a.cookie)).data.events.map(e=>e.action),['restore','suspend']);
 }finally{await new Promise(r=>{app.server.once('close',r);app.close()})}
});

test('Closed-alpha invitation is admin-only, bound to email, rotated, and consumed exactly once',async()=>{
 const app=createArena({dbPath:':memory:',adminEmail:email,adminInvite:invite,registrationMode:'invite'});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 const call=async(path,data,token,cookie)=>{const r=await fetch(base+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(cookie?{cookie}:{})},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
 try{
   const admin=await call('admin/setup',{email,password:pw,invite});const target='invited@example.invalid',request={name:'Invite Player',email:target,password:pw};
   assert.equal((await call('register',request)).status,403);
   assert.equal((await call('admin/invites',{email:target})).status,403);
   const old=await call('admin/invites',{email:target},undefined,admin.cookie);assert.equal(old.status,201);
   const next=await call('admin/invites',{email:target},undefined,admin.cookie);assert.equal(next.status,201);assert.notEqual(old.data.code,next.data.code);
   assert.equal((await call('register',{...request,invite:old.data.code})).status,403);
   assert.equal((await call('register',{...request,email:'wrong@example.invalid',invite:next.data.code})).status,403);
   const created=await call('register',{...request,invite:next.data.code});assert.equal(created.status,201);assert.equal(created.data.user.coins,100);
   assert.equal((await call('register',{...request,invite:next.data.code})).status,409);
   assert.equal(app.db.prepare('SELECT COUNT(*) n FROM access_invites WHERE redeemed IS NOT NULL').get().n,1);
   assert.equal(app.db.prepare('SELECT COUNT(*) n FROM access_invites WHERE hash=?').get(next.data.code).n,0);
 }finally{await new Promise(r=>{app.server.once('close',r);app.close()})}
});

test('After a timeout the owner can reconcile a deposit without a second charge (mock)',async t=>{
 let deposits=0,lookups=0;
 const adapter={enabled:true,secret,deposit:async()=>{deposits++;throw Error('timeout')},
 lookup:async id=>{lookups++;return {id:'mock-recovered',type:'deposit',method:'mobile',amount:1000,currency:'TZS',customer_reference:id,status:'completed'}}};
 const app=createArena({dbPath:':memory:',payments:adapter});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 t.after(()=>app.close());
 const base='http://127.0.0.1:'+app.server.address().port+'/api/';
 let cookie='';
 async function call(path,data){
  const r=await fetch(base+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',cookie},body:data&&JSON.stringify(data)});
  assert.ok(r.ok,path);
  cookie=r.headers.get('set-cookie')?.split(';')[0]||cookie;
  return r.json();
 }
 await call('register',{name:'Timeout Player',email:'timeout@example.invalid',password:pw});
 await call('payments/start',{phone:'255712345678',pack:'small',requestId:'mock-timeout-request'});
 const first=await call('payments/packs');
 assert.equal(first.pending.status,'unknown');
 assert.equal(first.balance,100);
 for(let n=0;n<2;n++)assert.equal((await call('payments/status?id='+first.pending.id)).status,'completed');
 const after=await call('payments/packs');
 assert.equal(after.balance,200);
 assert.equal(after.pending,null);
 assert.equal(deposits,1);
 assert.equal(lookups,1);
});
