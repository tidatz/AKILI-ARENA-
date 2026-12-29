const $=id=>document.getElementById(id);
const message=t=>$('status').textContent=t;
async function api(path,data){
 const response=await fetch('/api/'+path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:data===undefined?undefined:JSON.stringify(data)});
 const result=await response.json();if(!response.ok)throw new Error(result.error||'Request failed');return result;
}
function wipeCode(){$('recoveryCode').value='';$('recoveryResult').hidden=true}
function loggedOut(){wipeCode();$('access').hidden=false;$('manage').hidden=true;$('logout').hidden=true}
async function dashboard(){const d=await api('account/data');$('access').hidden=true;$('manage').hidden=false;$('logout').hidden=false;$('displayName').textContent=d.profile.name;$('summary').textContent=d.account.email+' • '+(d.verified?'Email verified':'Email not digitally verified')+' • '+d.profile.coins+' AC';$('deleteSection').hidden=d.account.role!=='player'}
function bind(id,fn){$(id).addEventListener('submit',async e=>{e.preventDefault();const form=e.target,b=form.querySelector('button');b.disabled=true;try{await fn(Object.fromEntries(new FormData(form)));form.reset()}catch(error){message(({'Invalid email or password.':'Hakiki email na nenosiri. Mchezaji mpya? Chagua Jisajili.','Account already exists.':'Email hii imesajiliwa. Chagua Ingia.','Name, email and password (12–128 characters) required.':'Jina lianze kwa herufi. Hakiki email na nenosiri la angalau herufi 12.'})[error.message]||error.message)}finally{for(const field of form.querySelectorAll('input[type=password]'))field.value='';b.disabled=false}})}
bind('login',async d=>{await api('login',d);await dashboard();message('Signed in.')});
bind('emailRecovery',async d=>{await api('account/recovery/request',d);message('If the email is verified and recovery is available, a code has been requested.')});
bind('redeem',async d=>{await api('account/recovery/redeem',d);loggedOut();message('Password reset. Sign in using your new password.')});
bind('password',async d=>{await api('account/password',d);wipeCode();message('Password changed. Previous sessions and saved recovery codes revoked.')});
bind('generate',async d=>{wipeCode();const r=await api('account/recovery/generate',d);$('recoveryCode').value=r.code;$('recoveryResult').hidden=false;message('Recovery code created. Save it privately now.')});
bind('deleteAccount',async d=>{const result=await api('account/delete',d);loggedOut();message(result.deleted?'Your account has been deleted.':'Your account is restricted and deletion is queued for financial review. Contact TIDA Academy if you need assistance.')});
$('logout').onclick=async()=>{try{await api('logout',{});loggedOut();message('Signed out.')}catch(e){message(e.message)}};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('recoveryCode').value);message('Code copied. Save it in a private password manager.')}catch{$('recoveryCode').select();message('Select and copy the code.')}};
$('hideCode').onclick=wipeCode;
$('download').onclick=async()=>{try{const d=await api('account/data'),url=URL.createObjectURL(new Blob([JSON.stringify(d,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='akili-arena-account-data.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){message(e.message)}};
function tab(create){
 $('register').hidden=!create;
 $('login').hidden=create;
 $('signUpTab').setAttribute('aria-pressed',String(create));
 $('signInTab').setAttribute('aria-pressed',String(!create));
 message('');
}
$('signInTab').onclick=()=>tab(false);
$('signUpTab').onclick=()=>tab(true);
api('health').then(h=>{
 if(h.registrationMode==='open'){
  $('tabs').hidden=false;
  tab(location.hash==='#register');
 }
}).catch(()=>{});
bind('register',async d=>{
 await api('register',{name:d.name.trim(),email:d.email.trim(),password:d.password});
 await dashboard();
 message('Umesajiliwa. Fungua AKILI ARENA kwenye simu na uchague Ingia kwa email na nenosiri lako.');
});
dashboard().catch(loggedOut);
