import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createArena} from '../server.mjs';
// Supply the trusted previous release backend directory. Never connects to a live database.
const previous=await import(resolve(process.argv[2],'server.mjs'));
assert.notEqual(previous.createArena,createArena);
const dir=mkdtempSync(resolve(tmpdir(),'arena-drill-'));
const account={name:'Rollback QA',email:'qa@example.invalid',password:randomUUID()};
let ticket;
try{
 for(const [i,start] of [previous.createArena,createArena,previous.createArena,createArena].entries()){
  const app=start({dbPath:resolve(dir,'test.sqlite'),registrationMode:'open',payments:{enabled:false},mailer:{enabled:false},adminEmail:'admin@example.invalid',adminInvite:randomUUID()});
  await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  try{
   let token;
   async function call(path,data){
    const r=await fetch('http://127.0.0.1:'+app.server.address().port+'/api/'+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data)});
    assert.ok(r.ok,path+' '+r.status);
    return r.json();
   }
   const state=await call(i?'login':'register',account);token=state.token;
   assert.equal(state.user.coins,i?120:100);
   assert.equal((await call('daily',{})).user.coins,120);
   if(i===1)ticket=(await call('support',{topic:'game'})).id;
   if(i===3)assert.equal((await call('support')).tickets[0].id,ticket);
   console.log(i%2?'candidate':'previous',i?'login':'register','120 AC',i===3?'ticket retained':'');
  } finally{await new Promise(r=>{app.server.once('close',r);app.close()})}
 }
}finally{rmSync(dir,{recursive:true,force:true})}
