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
 const data={id:'provider-mock-1',type:'deposit',method:'mobile',amount:1000,currency:'TZS',customer_reference:order.data.id,status:'completed'};
 const send=async(body)=>{const raw=JSON.stringify(body),stamp=String(Math.floor(Date.now()/1000)),signature=createHmac('sha256',secret).update(stamp+'.'+raw).digest('hex');return fetch(base+'/api/webhooks/abliner',{method:'POST',headers:{'Content-Type':'application/json','x-webhook-timestamp':stamp,'x-webhook-signature':signature},body:raw})};
 assert.equal((await send({id:'evt-wrong',event:'transaction.completed',data:{...data,amount:2000}})).status,409);
 const event={id:'evt-good',event:'transaction.completed',data};
 assert.equal((await send(event)).status,200);assert.equal((await send(event)).status,200);
 assert.equal((await request('state',undefined,token)).data.user.coins,200);
 }finally{await new Promise(r=>{app.server.once('close',r);app.close()})}
});
