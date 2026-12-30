// Execute the web controllers against a local HTTP server, with lightweight DOM stand-ins.
// This checks events and view state, not real browser layout or device input.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {createArena} from '../server.mjs';

async function page(name,run,hash=""){
 const adminEmail='qa-admin@example.invalid',adminInvite=randomUUID(),password=randomUUID();
 let charges=0;
 const payments={enabled:true,deposit:async(id,amount)=>{
  charges++;return {id:'payment-qa',type:'deposit',currency:'TZS',method:'mobile',status:'completed',customer_reference:id,amount};
 }};
 const app=createArena({dbPath:':memory:',adminEmail,adminInvite,registrationMode:'open',payments});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 try{
  const base='http://127.0.0.1:'+app.server.address().port;
  const html=readFileSync(new URL('../public/'+name+'.html',import.meta.url),'utf8');
  function node(){return {elements:{email:{value:''}},children:[],value:'',hidden:false,
   setAttribute(k,v){this[k]=v},append(...a){this.children.push(...a)},replaceChildren(...a){this.children=a;this.textContent=""},
   reset(){},scrollIntoView(){this.scrolled=true},focus(){this.focused=true},querySelector:()=>({}),querySelectorAll:()=>[],addEventListener(k,fn){this['on'+k]=fn}}}
  const nodes=Object.fromEntries([...html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)].map(m=>[m[1],{...node(),hidden:m[0].includes(' hidden')}]));
  const get=id=>{assert.ok(nodes[id],id);return nodes[id]};
  let cookie='',pending=0;
  async function localFetch(path,options){
   assert.ok(path.startsWith('/api/'));pending++;
   try{
    const res=await fetch(base+path,{...options,headers:{...options.headers,cookie}});
    cookie=res.headers.get('set-cookie')?.split(';')[0]??cookie;
    return res;
   }finally{pending--}
  }
  const context=vm.createContext({fetch:localFetch,window:{crypto},crypto,AbortSignal,location:{hash},document:{getElementById:get,createElement:node},Option:class{},FormData:class{constructor(form){return Object.entries(form.fields)}}});
  vm.runInContext(readFileSync(new URL('../public/'+name+'.js',import.meta.url),'utf8'),context);
  async function drain(){for(let i=0;i<150;i++){await new Promise(r=>setTimeout(r,10));if(!pending)return}assert.fail('View did not settle')}
  async function submit(id,fields){
   const el=get(id);el.fields=fields;el.elements.email.value=fields.email;
   await el.onsubmit({preventDefault(){},target:el});await drain();
  }
  await drain();await run({get,submit,drain,password,adminEmail,adminInvite,db:app.db,charges:()=>charges,expire:()=>{cookie=''}});
 }finally{await new Promise(r=>{app.server.once('close',r);app.close()})}
}
test('Player UI logic: register, review, edit, confirm once, logout and duplicate registration',()=>page('account',async({get,submit,password,charges})=>{
 const form={email:'player@example.invalid',password,name:'Amani'};
 await submit('register',form);assert.equal(get('balance').textContent,'100 AC');
 get('phone').value='0712345678';get('pack').value='medium';
 get('purchase').onsubmit({preventDefault(){}});assert.equal(get('review').hidden,false);
 get('editPay').onclick();assert.equal(charges(),0);
 get('purchase').onsubmit({preventDefault(){}});
 await Promise.all([get('confirmPay').onclick(),get('confirmPay').onclick()]);
 assert.equal(charges(),1);assert.equal(get('balance').textContent,'370 AC');
 await get('logout').onclick();assert.equal(get('balance').textContent,'');
 await submit('register',form);assert.equal(get('login').hidden,false);
 assert.equal(get('login').elements.email.value,form.email);
 await submit('login',form);assert.equal(get('balance').textContent,'370 AC');
}));
test('Admin UI logic: setup, dashboard, expired session clears private panels',()=>page('admin',async({get,submit,password,adminEmail,adminInvite,expire})=>{
 await submit('setup',{email:adminEmail,invite:adminInvite,password});
 assert.equal(get('dashboard').hidden,false);assert.equal(get('metrics').children.length,6);
 expire();await get('refresh').onclick();
 assert.equal(get('dashboard').hidden,true);assert.equal(get('metrics').children.length,0);
 assert.equal(get('auth').hidden,false);
}));

test('Admin can save a recovery code from the dashboard and hide it',()=>page('admin',async({get,submit,password,adminEmail,adminInvite})=>{
 await submit('setup',{email:adminEmail,invite:adminInvite,password});
 await submit('adminRecovery',{password});
 assert.equal(get('adminCodeBox').hidden,false);
 assert.match(get('adminCode').value,/^[a-f0-9]{48}$/);
 get('hideAdminCode').onclick();
 assert.equal(get('adminCode').value,'');
 assert.equal(get('adminCodeBox').hidden,true);
}));
test('Player files a game ticket, refreshes, and clears the case on logout',()=>page('account',async({get,submit,password})=>{
 await submit('register',{email:'player@example.invalid',password,name:'Amani'});
 await submit('helpForm',{topic:'game'});
 assert.match(get('helpStatus').textContent,/Ombi lako/);
 await get('checkHelp').onclick();
 assert.match(get('helpList').children[0].textContent,/Mechi.*Imepokelewa/);
 await get('logout').onclick();
 assert.equal(get('helpList').children.length,0);
}));
test('Admin audit navigation exposes older records and clears on loss of authentication',()=>page('admin',async({get,submit,password,adminEmail,adminInvite,db,expire})=>{
 await submit('setup',{email:adminEmail,invite:adminInvite,password});
 const actor=db.prepare("SELECT user_id FROM credentials WHERE role='admin'").get().user_id;
 const insert=db.prepare('INSERT INTO audit VALUES(?,?,?,?,?,?)'),now=Date.now()+10000;
 for(let i=0;i<27;i++)insert.run('view-'+String(i).padStart(2,'0'),actor,'fixture-'+i,'synthetic','Synthetic audit',now);
 await get('refresh').onclick();
 assert.equal(get('auditPage').textContent,'Ukurasa 1');assert.equal(get('audit').children.length,25);
 assert.equal(get('auditNext').disabled,false);assert.equal(get('auditPrev').disabled,true);
 await get('auditNext').onclick();
 assert.equal(get('auditPage').textContent,'Ukurasa 2');assert.equal(get('audit').children[0].children[0].textContent,'fixture-25');
 assert.equal(get('auditNext').disabled,true);assert.equal(get('auditPrev').disabled,false);
 await get('auditPrev').onclick();assert.equal(get('auditPage').textContent,'Ukurasa 1');
 expire();await get('refresh').onclick();
 assert.equal(get('audit').children.length,0);assert.equal(get('auditNext').disabled,true);assert.equal(get('auditPrev').disabled,true);
}));


test('Help deep link requires matching player login, then focuses existing support form',()=>page('account',async({get,submit,password,charges})=>{
 assert.equal(get('helpEntry').hidden,false);assert.equal(get('manage').hidden,true);assert.equal(get('playerHelp').focused,undefined);
 await submit('register',{email:'help-deeplink@example.invalid',name:'Help Player',password});
 assert.equal(get('manage').hidden,false);assert.equal(get('helpEntry').hidden,true);assert.equal(get('playerHelp').focused,true);
 assert.match(get('summary').textContent,/help-deeplink@example.invalid/);assert.equal(charges(),0);
},'#help'));
test('Recovery deep link opens saved-code panel without requiring a mail provider',()=>page('account',async({get,charges})=>{
 assert.equal(get('recoveryPanel').open,true);assert.equal(get('emailRecovery').hidden,true);assert.equal(get('manage').hidden,true);assert.equal(charges(),0);
},'#recover'));

test('Integrated RC7 admin diagnostics and bounded support page render together and clear on lost session',()=>page('admin',async({get,submit,password,adminEmail,adminInvite,db,expire})=>{
 await submit('setup',{email:adminEmail,invite:adminInvite,password});
 const now=Date.now(),minute=Math.floor(now/60000);
 db.prepare('INSERT INTO operation_counts VALUES(?,?,?,?)').run(minute,'login',401,3);
 await get('refresh').onclick();
 assert.match(get('flow').textContent,/Mechi zilizoanza 0/);
 assert.match(get('mobileAccess').children[0].textContent,/HTTP 401.*Maombi 3/);
 assert.equal(get('ticketsPage').textContent,'Ukurasa 1');
 expire();await get('refresh').onclick();
 assert.equal(get('mobileAccess').children.length,0);assert.equal(get('flow').textContent,'');
 assert.equal(get('tickets').children.length,0);assert.equal(get('dashboard').hidden,true);
}));
