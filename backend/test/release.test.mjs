import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createArena } from '../server.mjs';
import { ArenaMailer } from '../mailer.mjs';
const password='long-password-12345', nextPassword='another-long-password-123';
const adminEmail='owner@example.invalid',adminInvite='test-admin-invite-at-least-thirty-two-characters';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function setup(options={}){
 const app=createArena({dbPath:':memory:',...options});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 const call=async(path,data,token,cookie)=>{const r=await fetch(base+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...(cookie?{cookie}:{})},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
 return {app,call,close:()=>new Promise(r=>{app.server.once('close',r);app.close()})};
}
test('Verified registration fails closed without configured email',()=>{
 assert.throws(()=>createArena({dbPath:':memory:',registrationMode:'verified',mailer:{enabled:false}}),/requires a configured/);
});
test('Verified signup grants no account or coins until proof, then consumes code and permits email recovery',async()=>{
 const sent=[];const mailer={enabled:true,send:async d=>sent.push(d)};
 const a=await setup({registrationMode:'verified',mailer});try{
 const email='verified@example.invalid',form={name:'Verified Player',email,password};
 const register=await a.call('register',form);assert.equal(register.status,202);assert.equal(register.data.verificationRequired,true);assert.equal(register.data.token,undefined);
 assert.equal(a.app.db.prepare('SELECT COUNT(*) n FROM credentials').get().n,0);assert.equal(sent.length,1);
 const code=sent[0].text.match(/[a-f0-9]{48}/)[0];assert.ok(!JSON.stringify(register.data).includes(code));
 assert.equal((await a.call('account/verify',{registrationId:randomUUID(),code})).status,400);
 const verified=await a.call('account/verify',{registrationId:register.data.registrationId,code});assert.equal(verified.status,201);assert.equal(verified.data.user.coins,100);
 assert.equal((await a.call('account/verify',{registrationId:register.data.registrationId,code})).status,400);
 assert.equal((await a.call('account/data',undefined,verified.data.token)).data.verified,true);
 assert.equal((await a.call('account/recovery/request',{email})).status,202);
 assert.equal(sent.length,2);const mailCode=sent[1].text.match(/[a-f0-9]{48}/)[0];
 assert.equal((await a.call('account/recovery/redeem',{email,code:mailCode,newPassword:nextPassword})).status,200);
 assert.equal((await a.call('account/recovery/redeem',{email,code:mailCode,newPassword:password})).status,400);
 assert.equal((await a.call('state',undefined,verified.data.token)).status,401);
 assert.equal((await a.call('login',{email,password:nextPassword})).status,200);
 }finally{await a.close()}
});
test('Recovery code can be issued without any paid email service and used only once',async()=>{
 const a=await setup();try{
 const email='offline@example.invalid',created=await a.call('register',{name:'Offline Player',email,password});const token=created.data.token;
 assert.equal((await a.call('account/recovery/generate',{password:'wrong-password-123'},token)).status,400);
 const first=await a.call('account/recovery/generate',{password},token);const second=await a.call('account/recovery/generate',{password},token);assert.equal(first.status,201);assert.equal(second.status,201);
 assert.notEqual(first.data.code,second.data.code);
 assert.equal(a.app.db.prepare('SELECT COUNT(*) n FROM recovery_codes WHERE hash=?').get(second.data.code).n,0);
 assert.equal((await a.call('account/recovery/redeem',{email,code:first.data.code,newPassword:nextPassword})).status,400);
 assert.equal((await a.call('account/recovery/redeem',{email,code:second.data.code,newPassword:nextPassword})).status,200);
 assert.equal((await a.call('state',undefined,token)).status,401);
 assert.equal((await a.call('account/recovery/redeem',{email,code:second.data.code,newPassword:password})).status,400);
 assert.equal((await a.call('login',{email,password:nextPassword})).status,200);
 }finally{await a.close()}
});
test('Account deletion requires password and explicit confirmation; removes no-payment player data',async()=>{
 const a=await setup();try{
 const email='delete@example.invalid',p=await a.call('register',{name:'Delete Player',email,password});const t=p.data.token,id=p.data.user.id;
 assert.equal((await a.call('account/delete',{password,confirmation:'NO'},t)).status,400);
 assert.equal((await a.call('account/data',undefined,t)).data.profile.coins,100);
 const deleted=await a.call('account/delete',{password,confirmation:'DELETE'},t);assert.equal(deleted.status,200);assert.equal(deleted.data.deleted,true);
 for(const [table,col] of [['users','id'],['credentials','user_id'],['sessions','user_id'],['ledger','user_id']])assert.equal(a.app.db.prepare('SELECT COUNT(*) n FROM '+table+' WHERE '+col+'=?').get(id).n,0);
 assert.equal((await a.call('state',undefined,t)).status,401);assert.equal((await a.call('login',{email,password})).status,401);
 }finally{await a.close()}
});
test('Deletion request with existing financial record blocks account and queues review without destroying order',async()=>{
 const a=await setup({adminEmail,adminInvite});try{
 const admin=await a.call('admin/setup',{email:adminEmail,password,invite:adminInvite});const p=await a.call('register',{name:'Payment Player',email:'deletion-review@example.invalid',password});
 const id=p.data.user.id;a.app.db.prepare('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?)').run('mock-order',id,1000,100,'TZS',null,'completed',Date.now());
 const result=await a.call('account/delete',{password,confirmation:'DELETE'},p.data.token);assert.equal(result.status,202);assert.equal(result.data.review,true);
 assert.equal((await a.call('state',undefined,p.data.token)).status,401);assert.equal((await a.call('admin/deletions',undefined,undefined,admin.cookie)).data.requests[0].user_id,id);
 assert.equal(a.app.db.prepare('SELECT COUNT(*) n FROM orders WHERE user_id=?').get(id).n,1);
 const players=await a.call('admin/players',undefined,undefined,admin.cookie);
 assert.equal(players.data.players.find(x=>x.id===id).status,'deletion_review');
 assert.equal((await a.call('admin/moderate',{id,suspend:false,reason:'testing review safety'},undefined,admin.cookie)).status,409);
 assert.equal((await a.call('state',undefined,p.data.token)).status,401);
 assert.equal(a.app.db.prepare('SELECT COUNT(*) n FROM orders WHERE user_id=?').get(id).n,1);
 }finally{await a.close()}
});
test('Friendly institution event has free entry, no wallet or global rank change, but event standings',async()=>{
 const a=await setup({fast:true,adminEmail,adminInvite});try{
 const admin=await a.call('admin/setup',{email:adminEmail,invite:adminInvite,password});
 const [p,q]=await Promise.all([a.call('register',{name:'Friendly One',email:'friendly1@example.invalid',password}),a.call('register',{name:'Friendly Two',email:'friendly2@example.invalid',password})]);
 const ev=await a.call('admin/leagues',{title:'Friendly Arena',mode:'boxing',friendly:true,opens:new Date(Date.now()-10000).toISOString(),closes:new Date(Date.now()+60000).toISOString()},undefined,admin.cookie);
 assert.equal(ev.status,201);const eventId=ev.data.id;
 for(const player of [p,q]){const joined=await a.call('join',{mode:'boxing',eventId},player.data.token);assert.equal(joined.data.room.friendly,true);assert.equal(joined.data.user.coins,100)}
 let live;for(let i=0;i<70;i++){live=(await a.call('state',undefined,p.data.token)).data;if(live.room.status==='active')break;await sleep(20)}
 assert.equal(live.room.status,'active');assert.equal(live.user.coins,100);
 assert.equal((await a.call('input',{roomId:live.room.id,requestId:randomUUID(),action:'attack'},p.data.token)).data.accepted,true);
 await a.call('leave',{},q.data.token);
 let result;for(let i=0;i<70;i++){result=(await a.call('state',undefined,p.data.token)).data;if(result.room.status==='done')break;await sleep(20)}
 assert.equal(result.room.status,'done');assert.equal(result.room.results[0].id,p.data.user.id);assert.equal(result.room.results[0].reward,0);assert.equal(result.user.coins,100);assert.equal(result.user.lp,0);
 assert.equal((await a.call('league-ranks?id='+eventId,undefined,p.data.token)).data.players[0].lp,20);
 }finally{await a.close()}
});
test('Email adapter uses fixed provider endpoint without logging or returning secret',async()=>{
 let sent;const mailer=new ArenaMailer({key:'mock-sending-key',from:'Arena <arena@example.invalid>',fetcher:async (url,options)=>{sent={url,options};return new Response('{}',{status:200})}});
 await mailer.send({email:'player@example.invalid',subject:'Verification',text:'Mock code'});
 assert.equal(sent.url,'https://api.resend.com/emails');assert.equal(sent.options.redirect,'error');assert.equal(sent.options.headers.Authorization,'Bearer mock-sending-key');
 assert.deepEqual(JSON.parse(sent.options.body).to,['player@example.invalid']);
});

test('Mobile player opens home after signup and login, and only leaves a joined lobby',async()=>{
 const a=await setup({registrationMode:'open',adminEmail});
 try{
  const form={name:'Amani',email:'amani+arena@example.invalid',password};
  assert.equal((await a.call('register',{...form,email:adminEmail})).status,403);
  const created=await a.call('register',form);
  assert.equal(created.status,201);assert.equal(created.data.room,null);
  assert.equal((await a.call('register',form)).status,409);
  const logged=await a.call('login',{...form,name:''});
  assert.equal(logged.status,200);assert.equal(logged.data.room,null);
  const token=logged.data.token;assert.ok(token);
  const state=async()=> (await a.call('state',undefined,token)).data;
  assert.equal((await state()).room,null);
  assert.equal((await a.call('leave',{roomId:'',waitingOnly:true},token)).status,409);
  assert.equal((await state()).room,null);
  const joined=await a.call('join',{mode:'racing'},token);
  assert.equal(joined.status,200);assert.equal(joined.data.room.status,'waiting');
  assert.ok(joined.data.room.id);
  const left=await a.call('leave',{roomId:joined.data.room.id,waitingOnly:true},token);
  assert.equal(left.status,200);assert.equal(left.data.room,null);
  assert.equal((await state()).user.coins,created.data.user.coins);
 }finally{await a.close()}
});

test('Player dashboard survives export limit and respects logout',async()=>{
 const a=await setup({registrationMode:'open'});
 try{
  const {cookie}=await a.call('register',{email:'repeat@example.invalid',name:'Amani',password});
  const get=path=>a.call(path,undefined,undefined,cookie);
  for(let i=0;i<5;i++)assert.equal((await get('account/data')).status,200);
  assert.equal((await get('account/data')).status,429);
  for(let i=0;i<8;i++){
   const profile=await get('account/profile');
   assert.equal(profile.status,200);
   assert.equal(profile.data.profile.name,'Amani');
   assert.equal(profile.data.account.role,'player');
   assert.deepEqual(Object.keys(profile.data).sort(),['account','profile','verified']);
  }
  await a.call('logout',{},undefined,cookie);
  assert.equal((await get('account/profile')).status,401);
 }finally{await a.close()}
});
test('Dashboard reads six panels, protects player records and clears expired admin session',async()=>{
 const a=await setup({adminEmail,adminInvite,registrationMode:'open'});
 try{
  await a.call('admin/setup',{email:adminEmail,invite:adminInvite,password});
  const admin=await a.call('login',{email:adminEmail,password});
  assert.equal(admin.data.role,'admin');
  const p=await a.call('register',{name:'Amani',email:'panels@example.invalid',password});
  const read=(panel,cookie)=>a.call('admin/'+panel,undefined,undefined,cookie);
  for(const panel of ['orders','metrics','leagues','players','audit','deletions']){
   assert.equal((await read(panel,admin.cookie)).status,200,panel);
   assert.equal((await read(panel,p.cookie)).status,403,panel);
  }
  assert.equal((await a.call('payments/packs',undefined,undefined,admin.cookie)).status,403);
  await a.call('logout',{},undefined,admin.cookie);
  assert.equal((await read('players',admin.cookie)).status,403);
 }finally{await a.close()}
});
for(const [pack,amount,coins] of [['small',1000,100],['medium',2500,270],['large',5000,560]]){
 test('Mobile money mock '+pack+' failed then completed with one credit and admin reconciliation',async()=>{
  let calls=0;
  const payments={enabled:true,deposit:async(id,value)=>{
   calls++;
   return {type:'deposit',method:'mobile',id:'qa-'+calls,customer_reference:id,currency:'TZS',amount:value,status:calls===1?'failed':'completed'};
  }};
  const a=await setup({payments,adminEmail,adminInvite,registrationMode:'open'});
  try{
   const admin=await a.call('admin/setup',{email:adminEmail,invite:adminInvite,password});
   const p=await a.call('register',{name:'Amani',email:'coins@example.invalid',password});
   const request={owner:p.data.user.id,pack,phone:'255712345678',expectedAmount:amount,expectedCoins:coins,requestId:randomUUID()};
   const buy=(data)=>a.call('payments/start',data,p.data.token);
   const balance=async()=> (await a.call('payments/packs',undefined,p.data.token)).data.balance;
   assert.equal((await buy({...request,expectedAmount:amount+1})).status,409);
   assert.equal(calls,0);
   assert.equal((await buy(request)).data.status,'failed');
   assert.equal(await balance(),100);
   request.requestId=randomUUID();
   const results=await Promise.all([buy(request),buy(request)]);
   assert.equal(results[0].data.id,results[1].data.id);
   assert.equal(calls,2);assert.equal(await balance(),100+coins);
   const orders=await a.call('admin/orders',undefined,undefined,admin.cookie);
   assert.deepEqual(orders.data.orders.map(o=>o.status).sort(),['completed','failed']);
   assert.equal(orders.data.unresolved,0);
  }finally{await a.close()}
 });
}

test('Admin recovery is single-use and requires a fresh administrator login',async()=>{
 const a=await setup({adminEmail,adminInvite,registrationMode:'open',payments:{enabled:false}});
 try{
  assert.equal((await a.call('health')).data.checkoutEnabled,false);
  const admin=await a.call('admin/setup',{email:adminEmail,invite:adminInvite,password});
  const r=await a.call('account/recovery/generate',{password},undefined,admin.cookie);
  assert.equal(r.status,201);
  const payload={code:r.data.code,email:adminEmail,newPassword:nextPassword};
  assert.equal((await a.call('account/recovery/redeem',payload)).status,200);
  assert.equal((await a.call('account/recovery/redeem',payload)).status,400);
  assert.equal((await a.call('admin/metrics',undefined,undefined,admin.cookie)).status,403);
  const fresh=await a.call('login',{email:adminEmail,password:nextPassword});
  assert.equal(fresh.data.role,'admin');
  assert.equal((await a.call('admin/metrics',undefined,undefined,fresh.cookie)).status,200);
 }finally{await a.close()}
});

test('Duplicate league schedule is idempotent and audited exactly once',async()=>{
 const a=await setup({adminEmail,adminInvite});try{
 const admin=await a.call('admin/setup',{email:adminEmail,invite:adminInvite,password});
 const form={title:'Synthetic same event',mode:'sprint',friendly:true,opens:new Date(Date.now()+1000).toISOString(),closes:new Date(Date.now()+60000).toISOString()};
 const first=await a.call('admin/leagues',form,undefined,admin.cookie);
 const second=await a.call('admin/leagues',form,undefined,admin.cookie);
 assert.equal(first.status,201);assert.equal(second.status,200);assert.equal(first.data.id,second.data.id);
 const ranked=await a.call('admin/leagues',{...form,friendly:false},undefined,admin.cookie);
 assert.equal(ranked.status,201);assert.notEqual(ranked.data.id,first.data.id);
 assert.equal(a.app.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='create-league' AND target=?").get(first.data.id).n,1);
 }finally{await a.close()}
});

test('Per-account login rate limit expires without changing credentials',async()=>{
 let now=Date.now();
 const a=await setup({clock:()=>now});try{
 const email='throttle@example.invalid';
 await a.call('register',{name:'Throttle Player',email,password});
 for(let i=0;i<8;i++)assert.equal((await a.call('login',{email,password:'incorrect-password-123'})).status,401);
 assert.equal((await a.call('login',{email,password})).status,429);
 now+=61000;
 assert.equal((await a.call('login',{email,password})).status,200);
 }finally{await a.close()}
});

test('Daily reward reset reports next UTC midnight without changing wallet policy',async()=>{
 let now=Date.parse('2026-12-29T23:59:59Z');
 const a=await setup({clock:()=>now});try{
 const created=await a.call('register',{name:'Daily Test',email:'daily@example.invalid',password});
 assert.equal(created.data.dailyResetAt,Date.parse('2026-12-30T00:00:00Z'));
 const token=created.data.token;
 assert.equal((await a.call('daily',{},token)).data.user.coins,120);
 assert.equal((await a.call('daily',{},token)).data.user.coins,120);
 now+=2000;
 const state=await a.call('state',undefined,token);assert.equal(state.data.dailyClaimed,false);assert.equal(state.data.dailyResetAt,Date.parse('2026-12-31T00:00:00Z'));
 assert.equal((await a.call('daily',{},token)).data.user.coins,140);
 }finally{await a.close()}
});

test('Admin pages are bounded, consistently ordered, readonly and protected',async()=>{
 const a=await setup({adminEmail,adminInvite,registrationMode:'open'});try{
  const admin=await a.call('admin/setup',{email:adminEmail,invite:adminInvite,password});
  const p=await a.call('register',{name:'Pagination Player',email:'page@example.invalid',password});
  const actor=a.app.db.prepare("SELECT user_id FROM credentials WHERE role='admin'").get().user_id,owner=p.data.user.id,now=Date.now()+10000;
  const insert=a.app.db.prepare('INSERT INTO audit VALUES(?,?,?,?,?,?)');
  for(let i=0;i<7;i++)insert.run('page-'+i,actor,'fixture','target-'+i,'Synthetic audit',now);
  for(let i=0;i<5;i++)a.app.db.prepare('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?)').run('page-order-'+i,owner,1000,100,'TZS',null,'failed',now);
  const get=path=>a.call('admin/'+path,undefined,undefined,admin.cookie);
  const first=await get('audit?limit=3&offset=0'),second=await get('audit?limit=3&offset=3');
  assert.equal(first.status,200);assert.deepEqual(first.data.page,{offset:0,limit:3,hasNext:true});
  assert.deepEqual(first.data.events.map(e=>e.target),['target-0','target-1','target-2']);
  assert.deepEqual(second.data.events.map(e=>e.target),['target-3','target-4','target-5']);
  const tail=await get('audit?limit=3&offset=6');
  assert.equal(tail.data.events[0].target,'target-6');assert.equal(tail.data.page.hasNext,false);
  const orders=await get('orders?limit=2&offset=2');
  assert.deepEqual(orders.data.orders.map(e=>e.id),['page-order-2','page-order-3']);
  assert.equal(orders.data.page.hasNext,true);
  for(const endpoint of ['players','orders','leagues','deletions','operations','audit']){
   const response=await get(endpoint+'?limit=2&offset=0');assert.equal(response.status,200,endpoint);
   assert.equal(response.data.page.limit,2);
   assert.equal((await get(endpoint+'?limit=0')).status,400);
   assert.equal((await get(endpoint+'?offset=-1')).status,400);
   assert.equal((await a.call('admin/'+endpoint+'?limit=2',undefined,p.data.token)).status,403);
  }
  assert.equal((await get('audit?limit=201')).status,400);
  assert.equal((await get('audit?limit=2&limit=3')).status,400);
  assert.equal((await get('audit?offset=100001')).status,400);
  assert.equal(a.app.db.prepare('SELECT COUNT(*) n FROM orders').get().n,5);
  assert.equal(a.app.db.prepare('SELECT coins FROM users WHERE id=?').get(owner).coins,100);
 }finally{await a.close()}
});

test('Expired idle queue is explicit, private, uncharged, expires and clears on rejoin',async()=>{
 let now=Date.now();const a=await setup({fast:true,clock:()=>now});try{
  const p=await a.call('register',{name:'Queue Player',email:'queue@example.invalid',password});
  const q=await a.call('register',{name:'Other Player',email:'queue-other@example.invalid',password});
  const token=p.data.token,joined=await a.call('join',{mode:'boxing'},token),id=joined.data.room.id;
  now+=19000;assert.equal((await a.call('state',undefined,token)).data.room.id,id);
  now+=20001;const expired=(await a.call('state',undefined,token)).data;
  assert.equal(expired.room,null);assert.equal(expired.queueNotice.reason,'idle');assert.equal(expired.queueNotice.roomId,id);assert.equal(expired.user.coins,100);
  assert.equal((await a.call('state',undefined,q.data.token)).data.queueNotice,undefined);
  assert.equal(a.app.db.prepare('SELECT COUNT(*) n FROM entries').get().n,0);
  const rejoined=(await a.call('join',{mode:'boxing'},token)).data;assert.notEqual(rejoined.room.id,id);assert.equal(rejoined.queueNotice,undefined);
  now+=20001;assert.equal((await a.call('state',undefined,token)).data.queueNotice.reason,'idle');
  now+=300001;assert.equal((await a.call('state',undefined,token)).data.queueNotice,undefined);
  assert.equal(a.app.db.prepare('SELECT COUNT(*) n FROM entries').get().n,0);
 }finally{await a.close()}
});
test('League closes while waiting: terminal reason, no entry or wallet change',async()=>{
 let now=Date.now();const a=await setup({fast:true,clock:()=>now,adminEmail,adminInvite});try{
  const admin=await a.call('admin/setup',{email:adminEmail,password,invite:adminInvite});
  const p=await a.call('register',{name:'League Wait',email:'queue-league@example.invalid',password});
  const event=await a.call('admin/leagues',{title:'Closed soon',mode:'boxing',friendly:false,opens:new Date(now-1000).toISOString(),closes:new Date(now+1000).toISOString()},undefined,admin.cookie);
  const joined=await a.call('join',{mode:'boxing',eventId:event.data.id},p.data.token);assert.equal(joined.status,200);
  now+=1001;await sleep(100);
  const state=(await a.call('state',undefined,p.data.token)).data;assert.equal(state.room,null);assert.equal(state.queueNotice.reason,'event_closed');assert.equal(state.user.coins,100);assert.equal(a.app.db.prepare('SELECT COUNT(*) n FROM entries').get().n,0);
 }finally{await a.close()}
});
test('Existing countdown cancels when one player expires; returning player rejoins without old countdown or charge',async()=>{
 let now=Date.now();const a=await setup({fast:true,clock:()=>now});try{
 const p=await a.call('register',{name:'Countdown One',email:'count1@example.invalid',password});
 const q=await a.call('register',{name:'Countdown Two',email:'count2@example.invalid',password});
 await a.call('join',{mode:'boxing'},p.data.token);await a.call('join',{mode:'boxing'},q.data.token);await sleep(80);
 const joined=(await a.call('state',undefined,p.data.token)).data;assert.equal(joined.room.status,'countdown');
 // Keep q recent directly via disposable in-memory room fixture; p is stale.
 now+=20001;a.app.rooms.get(joined.room.id).players.get(q.data.user.id).lastSeen=now;
 const expired=(await a.call('state',undefined,p.data.token)).data;assert.equal(expired.queueNotice.reason,'idle');
 const waiting=(await a.call('state',undefined,q.data.token)).data;assert.equal(waiting.room.status,'waiting');assert.equal(waiting.room.startAt,null);
 const again=(await a.call('join',{mode:'boxing'},p.data.token)).data;assert.equal(again.room.id,joined.room.id);assert.equal(again.room.status,'waiting');assert.equal(again.queueNotice,undefined);assert.equal(again.user.coins,100);
 assert.equal(a.app.db.prepare('SELECT COUNT(*) n FROM entries').get().n,0);
 }finally{await a.close()}
});

test('Authenticated state reports actual arcade flag without opening a match or changing balance',async()=>{
 for(const arcadeEnabled of [false,true]){
  const a=await setup({arcadeEnabled});try{
   const p=await a.call('register',{email:'feature-'+arcadeEnabled+'@example.invalid',name:'Flag Player',password});
   const status=await a.call('health');
   assert.equal(status.data.features.arcadeRacing,arcadeEnabled);
   assert.equal(p.data.features.arcadeRacing,arcadeEnabled);
   const state=await a.call('state',undefined,p.data.token);assert.equal(state.data.features.arcadeRacing,arcadeEnabled);assert.equal(state.data.room,null);assert.equal(state.data.user.coins,100);
   if(!arcadeEnabled){const denied=await a.call('join',{mode:'racing',ruleset:'arcade-v2',track:0},p.data.token);assert.equal(denied.status,503);}
   assert.equal(a.app.db.prepare('SELECT COUNT(*) n FROM entries').get().n,0);
  }finally{await a.close()}
 }
});

test('A player reconnecting after active inactivity cannot revive expired combat or spend entry twice',async()=>{
 let now=Date.now();
 const a=await setup({clock:()=>now,registrationMode:'open',mailer:{enabled:false},payments:{enabled:false}});try{
  const p=await a.call('register',{name:'Expired Fighter',email:'expired-fighter@example.invalid',password});
  const q=await a.call('register',{name:'Active Fighter',email:'active-fighter@example.invalid',password});
  await a.call('join',{mode:'boxing'},p.data.token);const joined=await a.call('join',{mode:'boxing'},q.data.token);
  await sleep(180);now+=5001;await sleep(180);
  const state=(await a.call('state',undefined,q.data.token)).data;
  assert.equal(state.room.status,'active');assert.equal(state.user.coins,90);
  const hit=await a.call('input',{action:'attack',roomId:joined.data.room.id,requestId:randomUUID()},q.data.token);
  assert.equal(hit.data.accepted,true);
  now+=25001;
  // Keep the opponent's synthetic heartbeat fresh without sending another combat action.
  a.app.rooms.get(joined.data.room.id).players.get(q.data.user.id).lastSeen=now;
  const late=await a.call('input',{action:'attack',roomId:joined.data.room.id,requestId:randomUUID()},p.data.token);
  assert.equal(late.status,409);await sleep(180);
  const after=(await a.call('state',undefined,q.data.token)).data;
  assert.equal(after.room.status,'done');assert.equal(after.room.players.find(x=>x.id===p.data.user.id).forfeit,true);
  assert.equal(after.room.players.find(x=>x.id===q.data.user.id).health,100);
  assert.equal((await a.call('state',undefined,p.data.token)).data.user.coins,90);
  assert.equal(after.user.coins,110);
  assert.equal(a.app.db.prepare("SELECT COUNT(*) n FROM ledger WHERE reason='Match entry'").get().n,2);
  assert.equal(a.app.db.prepare("SELECT COUNT(*) n FROM users u WHERE u.coins<>(SELECT COALESCE(SUM(delta),0) FROM ledger WHERE user_id=u.id)").get().n,0);
 }finally{await a.close()}
});

test('Player and admin routes enforce roles and ownership without real payment or cross-account support leakage',async()=>{
 let providerCalls=0;
 const a=await setup({adminEmail,adminInvite,registrationMode:'open',mailer:{enabled:false},
   payments:{enabled:false,deposit:async()=>{providerCalls++;throw Error('must not execute')},lookup:async()=>{providerCalls++;throw Error('must not execute')}}});try{
  const admin=await a.call('admin/setup',{email:adminEmail,invite:adminInvite,password});
  const p=await a.call('register',{name:'Owner Fixture',email:'owner-fixture@example.invalid',password});
  const q=await a.call('register',{name:'Other Fixture',email:'other-fixture@example.invalid',password});
  const order='AC-fictional-owned-order';
  a.app.db.prepare('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?)').run(order,p.data.user.id,1000,100,'TZS',null,'failed',Date.now());
  const ticket=await a.call('support',{topic:'payment',orderId:order},p.data.token);assert.equal(ticket.status,201);
  assert.equal((await a.call('support',{topic:'payment',orderId:order},q.data.token)).status,400);
  assert.deepEqual((await a.call('support',undefined,q.data.token)).data.tickets,[]);
  assert.equal((await a.call('payments/status?id='+order,undefined,q.data.token)).status,404);
  assert.equal((await a.call('admin/support',{id:ticket.data.id,status:'review'},p.data.token)).status,403);
  assert.equal((await a.call('admin/operations',undefined,q.data.token)).status,403);
  assert.equal((await a.call('join',{mode:'boxing'},undefined,admin.cookie)).status,403);
  assert.equal((await a.call('payments/start',{pack:'medium',phone:'255700000000',requestId:randomUUID()},q.data.token)).status,503);
  assert.equal(providerCalls,0);assert.equal(a.app.db.prepare('SELECT COUNT(*) n FROM orders').get().n,1);
  assert.equal(a.app.db.prepare('SELECT COUNT(*) n FROM help_tickets').get().n,1);
  for(const x of [p,q])assert.equal((await a.call('state',undefined,x.data.token)).data.user.coins,100);
 }finally{await a.close()}
});
