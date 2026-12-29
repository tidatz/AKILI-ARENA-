const $=id=>document.getElementById(id);
const message=t=>$('status').textContent=t;
let entryDestination=location.hash==='#help'?'help':location.hash==='#recover'?'recover':'';
function focusEntry(){
 if(entryDestination==='help'){
  $('helpEntry').hidden=!!profileId;
  if(profileId){$('playerHelp').scrollIntoView?.({block:'start'});$('playerHelp').focus?.({preventScroll:true});entryDestination=''}
 }else if(entryDestination==='recover'){
  $('recoveryPanel').open=true;
  if(profileId){$('recoveryManage').scrollIntoView?.({block:'start'});$('recoveryManage').focus?.({preventScroll:true});entryDestination=''}
 }
}

async function api(path,data){
 let response;try{response=await fetch('/api/'+path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:data===undefined?undefined:JSON.stringify(data),signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(25000):undefined});}catch{throw new Error("Hakiki mtandao. Kama ulijisajili, jaribu kuingia kabla ya kurudia.")}
 if(response.status===401&&profileId&&path!=='login'){
  loggedOut();message('Muda wa kuingia umeisha. Ingia tena na uhakiki salio kabla ya kutuma ombi jipya.');
  throw new Error('Ingia tena na uhakiki salio kabla ya kutuma ombi jipya.');
 }
 if(response.status===429)throw new Error('Subiri dakika moja kisha ujaribu tena.');
 if(response.status>=500)throw new Error('Huduma haipatikani kwa sasa. Jaribu baadaye.');
 const result=await response.json();if(!response.ok)throw new Error(result.error||'Request failed');return result;
}
function wipeCode(){$('recoveryCode').value='';$('recoveryResult').hidden=true}
const helpTopics={access:'Kuingia',wallet:'Salio',game:'Mechi',payment:'Malipo'};
const helpStates={open:'Imepokelewa',review:'Inakaguliwa',closed:'Imefungwa'};
async function listHelp(){
 const epoch=viewEpoch;
 try{
  const data=await api('support');
  if(epoch!==viewEpoch)return;
  $('helpList').replaceChildren();
  for(const t of data.tickets){
   const li=document.createElement('li');
   li.textContent=helpTopics[t.topic]+' • '+t.id.slice(0,8)+' • '+helpStates[t.status];
   $('helpList').append(li);
  }
  $('helpStatus').textContent=data.tickets.length?'':'Bado huna maombi.';
 }catch{if(epoch===viewEpoch)$('helpStatus').textContent='Imeshindikana kusoma maombi.'}
}
$('checkHelp').onclick=listHelp;
$('helpForm').addEventListener('submit',async e=>{
 e.preventDefault();
 const epoch=viewEpoch,form=e.target,b=form.querySelector('button'),d=Object.fromEntries(new FormData(form));b.disabled=true;
 try{
  const result=await api('support',{topic:d.topic,orderId:d.topic==='payment'?d.orderId.trim():undefined});
  if(epoch!==viewEpoch)return;
  form.reset();await listHelp();
  if(epoch===viewEpoch)$('helpStatus').textContent='Ombi lako • '+result.id.slice(0,8);
 }catch(err){if(epoch===viewEpoch)$('helpStatus').textContent=err.message}
 finally{b.disabled=false}
});
function loggedOut(){$('helpList').replaceChildren();$('helpStatus').textContent='';$('helpForm').reset();viewEpoch++;profileId='';registrationId='';$('verifyRegistration').reset();$('verifyRegistration').hidden=true;resetWallet();$('displayName').textContent=$('summary').textContent='';wipeCode();$('access').hidden=false;$('manage').hidden=true;$('logout').hidden=true;focusEntry()}
let profileId='',viewEpoch=0,registrationId='',registrationMode='',accessBusy=false;
async function dashboard(){
 const epoch=++viewEpoch;
 const d=await api('account/profile');
 if(epoch!==viewEpoch)return;
 if(d.account.role==='admin'){location.replace('/');return}
 profileId=d.profile.id;
 $('access').hidden=true;$('manage').hidden=false;$('logout').hidden=false;$('displayName').textContent=d.profile.name;$('summary').textContent=d.account.email+' • '+(d.verified?'Email imethibitishwa':'Email haijathibitishwa');resetWallet();$('playTip').hidden=$('deleteSection').hidden=d.account.role!=='player';if(d.account.role==='player'){loadWallet();listHelp();focusEntry()}}
function bind(id,fn){$(id).addEventListener('submit',async e=>{e.preventDefault();const form=e.target,b=form.querySelector('button');b.disabled=true;try{await fn(Object.fromEntries(new FormData(form)));form.reset()}catch(error){
 if(id==='register'&&error.message==='Account already exists.'){
  tab(false);
  $('login').elements.email.value=form.elements.email.value.trim();
 }
 message(({'Invalid or expired recovery code.':'Msimbo si sahihi au muda wake umeisha.','Invalid password.':'Hakiki nenosiri lako la sasa.','Use the secure admin setup page.':'Email hii ni ya admin. Tumia akaunti tofauti ya mchezaji.','Invalid email or password.':'Hakiki email na nenosiri. Mchezaji mpya? Chagua Jisajili.','Account already exists.':'Email hii imesajiliwa. Chagua Ingia.','Name, email and password (12–128 characters) required.':'Jina lianze kwa herufi. Hakiki email na nenosiri la angalau herufi 12.'})[error.message]||error.message)}finally{for(const field of form.querySelectorAll('input[type=password]'))field.value='';b.disabled=false}})}
bind('login',d=>runAccess(async()=>{await api('login',{...d,email:d.email.trim()});await dashboard();message('Umeingia.')}));
bind('emailRecovery',async d=>{await api('account/recovery/request',d);message('Msimbo umeombwa ikiwa barua pepe imethibitishwa na huduma inapatikana.')});
bind('redeem',async d=>{await api('account/recovery/redeem',{...d,code:d.code.trim()});loggedOut();tab(false);$('recoveryPanel').open=false;$('login').elements.email.value=d.email.trim();message('Ingia kwa nenosiri lako jipya.')});
bind('password',async d=>{await api('account/password',d);wipeCode();message('Umebadili nenosiri. Tengeneza msimbo mpya wa kurejesha akaunti.')});
bind('generate',async d=>{wipeCode();const r=await api('account/recovery/generate',d);$('recoveryCode').value=r.code;$('recoveryResult').hidden=false;message('Hifadhi msimbo wako kwa siri sasa.')});
bind('deleteAccount',async d=>{const result=await api('account/delete',d);loggedOut();message(result.deleted?'Akaunti yako imefutwa.':'Akaunti yako imezuiwa kwa uhakiki wa malipo kabla ya kufutwa. Wasiliana na TIDA Academy.')});
$('logout').onclick=async()=>{try{await api('logout',{});loggedOut();message('Umetoka.')}catch(e){message(e.message)}};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('recoveryCode').value);message('Umenakili msimbo. Uuhifadhi kwa siri.')}catch{$('recoveryCode').select();message('Chagua na unakili msimbo.')}};
$('hideCode').onclick=wipeCode;
$('download').onclick=async()=>{try{const d=await api('account/data'),url=URL.createObjectURL(new Blob([JSON.stringify(d,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='akili-arena-account-data.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){message(e.message)}};
function tab(create){
 if(accessBusy)return;
 registrationId='';$('verifyRegistration').reset();$('verifyRegistration').hidden=true;
 $('register').hidden=!create;
 $('login').hidden=create;
 $('signUpTab').setAttribute('aria-pressed',String(create));
 $('signInTab').setAttribute('aria-pressed',String(!create));
 message('');
}
$('signInTab').onclick=()=>tab(false);
$('signUpTab').onclick=()=>tab(true);
focusEntry();
api('health').then(h=>{
 $('emailRecovery').hidden=!h.emailRecovery;
 focusEntry();
 registrationMode=h.registrationMode;
 if(['open','verified','invite'].includes(registrationMode)){
  $('tabs').hidden=false;
  const invite=registrationMode==='invite';$('inviteField').hidden=!invite;$('inviteCode').disabled=!invite;$('inviteCode').required=invite;
  tab(location.hash==='#register');
 }
}).catch(()=>message('Imeshindikana kuunganisha seva. Hakiki mtandao na upakie ukurasa upya.'));
async function runAccess(fn){
 if(accessBusy)throw Error('Subiri ombi la sasa limalizike.');
 accessBusy=true;viewEpoch++;
 for(const id of ['signInTab','signUpTab','restartRegistration'])$(id).disabled=true;
 try{await fn()}finally{accessBusy=false;for(const id of ['signInTab','signUpTab','restartRegistration'])$(id).disabled=false}
}
function signupComplete(){registrationId='';$('verifyRegistration').hidden=true;message('Umesajiliwa. Fungua AKILI ARENA kwenye simu na uchague Ingia kwa email na nenosiri lako.');}
bind('register',d=>runAccess(async()=>{
 const result=await api('register',{name:d.name.trim(),email:d.email.trim(),password:d.password,...(registrationMode==='invite'?{invite:d.invite.trim()}:{})});
 if(result.verificationRequired===true){
  if(typeof result.registrationId!=='string'||!result.registrationId)throw Error('Ombi la uthibitishaji halijathibitishwa.');
  registrationId=result.registrationId;$('register').hidden=true;$('login').hidden=true;$('verifyRegistration').hidden=false;
  message('Weka msimbo uliotumwa kwenye barua pepe yako.');return;
 }
 await dashboard();signupComplete();
}));
bind('verifyRegistration',d=>runAccess(async()=>{
 if(!registrationId)throw Error('Anza usajili upya.');
 const result=await api('account/verify',{registrationId,code:d.code.trim()});
 if(!result.user||!result.token)throw Error('Uthibitishaji haujakamilika.');
 registrationId='';$('verifyRegistration').hidden=true;$('login').hidden=false;await dashboard();signupComplete();
}));
$('restartRegistration').onclick=()=>tab(true);

let generation=0,packs=[],pending=null,draft=null;
function resetWallet(){
 generation++;
 packs=[];pending=null;draft=null;
 $('purchase').reset();$('activity').replaceChildren();$('history').replaceChildren();
 $('review').hidden=$('purchase').hidden=$('wallet').hidden=true;
 for(const id of ['receipt','payStatus','balance','quote'])$(id).textContent='';
}
function renderActivity(data){
 const reasons={'Welcome bonus':'Karibu Arena','Daily bonus':'Zawadi ya siku','Match entry':'Ada ya mchezo','Match reward':'Zawadi ya ushindi','Server interruption refund':'Ada imerudishwa','Verified coin purchase':'Ununuzi wa AC'};
 const modes={boxing:'Mind Boxing',racing:'Speed Racing',sprint:'Sprint Battle'};
 const rows=(target,items,empty,format)=>{
  const list=$(target);
  list.replaceChildren();
  for(const item of items){
   const row=document.createElement('li'),description=document.createElement('div');
   const [title,value]=format(item);
   const date=document.createElement('small');
   date.textContent=new Date(item.created).toLocaleString('sw-TZ',{dateStyle:'medium',timeStyle:'short'});
   description.append(title,date);
   const result=document.createElement('b');
   result.textContent=value;
   row.append(description,result);list.append(row);
  }
  if(!items.length)list.textContent=empty;
 };
 rows('activity',data.activity||[],'Hakuna mabadiliko ya salio.',x=>[
  reasons[x.reason]||x.reason.replace('Cosmetic: ','Mtindo • '),(x.delta>0?'+':'')+x.delta+' AC'
 ]);
 rows('history',data.history||[],'Hujamaliza mechi ya mtandaoni.',x=>[
  modes[x.mode]||x.mode,x.status==='cancelled'?'Ilisitishwa':'#'+x.rank+' • +'+x.reward+' AC'
 ]);
}
const label=p=>p.coins+' AC  ·  TZS '+p.amount.toLocaleString('en-US');
const payMessage=t=>$('payStatus').textContent=t;
async function loadWallet(check=false){
 const current=++generation;
 $('wallet').hidden=false;
 $('purchase').hidden=$('review').hidden=$('refreshPay').disabled=true;
 $('refreshPay').hidden=false;
 payMessage('Inahakiki salio…');
 try{
  if(check&&pending)await api('payments/status?id='+encodeURIComponent(pending.id));
  if(current!==generation)return;
  const data=await api('payments/packs');
  if(current!==generation)return;
  if(data.owner!==profileId){loggedOut();message('Akaunti imebadilika. Ingia tena.');return}
  renderActivity(data);
  packs=data.packs;pending=data.pending;
  $('balance').textContent=data.balance+' AC';
  const order=pending||data.last;
  const state={completed:'Imelipwa',failed:'Imeshindikana'};
  $('receipt').textContent=order?[state[order.status]||'Inasubiri',label(order),order.id].join(' • '):'';
  $('refreshPay').textContent=pending?'Angalia hali ya malipo':'Hakiki salio';
  if(pending)return payMessage('Tunasubiri uthibitisho. Usilipe tena. Hakiki ombi kwenye simu yako kisha angalia hali hapa.');
  if(!data.enabled)return payMessage('Ununuzi wa AC bado haujafunguliwa. Unaweza kuendelea kucheza.');
  $('pack').replaceChildren(...packs.map(p=>new Option(label(p),p.id)));
  $('purchase').hidden=false;
  payMessage('Chagua kifurushi cha AC.');
 }catch{if(current===generation)payMessage('Hali haijathibitishwa. Usilipe tena. Hakiki salio baada ya muda.')}
 finally{if(current===generation)$('refreshPay').disabled=false}
}
$('refreshPay').onclick=()=>loadWallet(true);
$('purchase').onsubmit=e=>{
 e.preventDefault();
 const phone=$('phone').value.replace(/[\s-]/g,'').replace(/^\+/,'').replace(/^0/,'255');
 if(!/^255[67]\d{8}$/.test(phone))return payMessage('Hakiki namba ya Tanzania inayoanza na 06 au 07.');
 const p=packs.find(x=>x.id===$('pack').value);
 if(!p||pending)return;
 if(!window.crypto?.randomUUID)return payMessage('Tumia kivinjari cha kisasa chenye HTTPS. Hakuna ombi lililotumwa.');
 draft={owner:profileId,pack:p.id,phone,requestId:crypto.randomUUID(),expectedAmount:p.amount,expectedCoins:p.coins};
 $('quote').textContent=label(p)+' • +'+phone+' • Malipo ya mara moja';
 $('purchase').hidden=$('refreshPay').hidden=true;
 $('review').hidden=false;
 payMessage('Hakikisha namba na kiasi ni sahihi.');
};
$('editPay').onclick=()=>{
 draft=null;
 $('review').hidden=true;
 $('purchase').hidden=$('refreshPay').hidden=false;
 $('quote').textContent='';
 payMessage('');
};
$('confirmPay').onclick=async()=>{
 if(!draft||pending)return;
 const data=draft,current=generation;
 draft=null;
 $('review').hidden=true;
 $('quote').textContent=$('phone').value='';
 payMessage('Inatuma ombi moja…');
 try{
  await api('payments/start',data);
  if(current===generation)await loadWallet();
 }catch{
  if(current!==generation)return;
  $('refreshPay').hidden=false;
  payMessage('Ombi halijathibitishwa. Usitume tena. Hakiki salio na ujumbe wa simu.');
 }
};
const initialEpoch=viewEpoch+1;
dashboard().catch(()=>{if(initialEpoch===viewEpoch)loggedOut()});
