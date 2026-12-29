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
