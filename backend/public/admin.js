const $=id=>document.getElementById(id);
let recoveryEpoch=0,dashboardEpoch=0;
const panelPaths={tickets:'operations',players:'players',leagues:'leagues',orders:'orders',deletions:'deletions',audit:'audit'};
const offsets=Object.fromEntries(Object.keys(panelPaths).map(k=>[k,0]));
const pageSize=25;
function panelUrl(key){return 'admin/'+panelPaths[key]+'?limit='+pageSize+'&offset='+offsets[key]}
function showPage(key,data){
 const p=data.page;if(!p)return;
 $(key+'Page').textContent='Ukurasa '+(Math.floor(p.offset/p.limit)+1);
 $(key+'Prev').disabled=p.offset===0;
 $(key+'Next').disabled=!p.hasNext||p.offset+p.limit>100000;
}
function resetPages(){
 for(const key of Object.keys(panelPaths)){
  offsets[key]=0;$(key+'Page').textContent='Ukurasa 1';$(key+'Prev').disabled=$(key+'Next').disabled=true;
 }
}
function movePage(key,step){
 offsets[key]=Math.max(0,Math.min(100000,offsets[key]+step*pageSize));
 $(key+'Prev').disabled=$(key+'Next').disabled=true;
 return dashboard().catch(e=>status(e.message));
}
for(const key of Object.keys(panelPaths)){
 $(key+'Prev').onclick=()=>movePage(key,-1);
 $(key+'Next').onclick=()=>movePage(key,1);
}
function hideRecovery(){
 recoveryEpoch++;
 $('adminCode').value='';
 $('adminCodeBox').hidden=true;
}
$('hideAdminCode').onclick=hideRecovery;
window.addEventListener?.('pagehide',hideRecovery);
$('adminRecovery').addEventListener('submit',async e=>{
 e.preventDefault();
 const form=e.target,button=form.querySelector('button');
 button.disabled=true;
 hideRecovery();
 const current=recoveryEpoch;
 try{
  const result=await api('account/recovery/generate',Object.fromEntries(new FormData(form)));
  if(current!==recoveryEpoch||$('dashboard').hidden)return;
  $('adminCode').value=result.code;
  $('adminCodeBox').hidden=false;
  status('Hifadhi msimbo huu sasa kisha ufiche.');
 }catch(err){status(err.message==='Invalid password.'?'Hakiki nenosiri lako la sasa.':err.message)}
 finally{form.reset();button.disabled=false}
});
async function api(path,data){const r=await fetch('/api/'+path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:data===undefined?undefined:JSON.stringify(data)});if((r.status===401&&path.startsWith('account/'))||((r.status===401||r.status===403)&&path.startsWith('admin/')&&path!=='admin/setup')){
  dashboardEpoch++;resetPages();
  if(!$('dashboard').hidden){
   $('dashboard').hidden=$('logout').hidden=true;
   $('auth').hidden=false;
   for(const id of ['metrics','players','leagues','orders','audit','deletions','tickets','ops','delays','flow','mobileAccess'])$(id).replaceChildren();
   $('inviteCode').value='';$('inviteOutput').hidden=true;
   $('moderation').reset();$('moderation').hidden=true;
   $('passwordChange').reset();hideRecovery();$('adminRecovery').reset();
   $('paymentHealth').textContent='';
  }
  throw new Error('Ingia tena kwa akaunti ya msimamizi.');
 }
 const d=await r.json();if(!r.ok)throw new Error(d.error||'Request failed');return d}
const status=t=>$('status').textContent=t;
function renderRows(el,rows,keys){el.replaceChildren();for(const row of rows){const tr=document.createElement('tr');for(const k of keys){const td=document.createElement('td');td.textContent=String(row[k]??'');tr.append(td)}el.append(tr)}}
function renderPlayers(players){
 $('players').replaceChildren();
 for(const p of players){
   const tr=document.createElement('tr');
   for(const k of ['name','coins','xp','lp','status']){const td=document.createElement('td');td.textContent=String(p[k]??'');tr.append(td)}
   const td=document.createElement('td'),btn=document.createElement('button');btn.type='button';if(p.status==='deletion_review'){td.textContent='Inasubiri mapitio ya kufuta';tr.append(td);$('players').append(tr);continue;}btn.textContent=p.status==='suspended'?'Rejesha':'Simamisha';btn.onclick=()=>{
     const form=$('moderation');form.reset();form.elements.id.value=p.id;form.elements.suspend.value=String(p.status!=='suspended');$('moderationTitle').textContent=btn.textContent+' '+p.name;
     $('moderationConfirm').textContent=btn.textContent;form.hidden=false;form.scrollIntoView({behavior:'smooth',block:'center'});form.elements.reason.focus();
   };td.append(btn);tr.append(td);$('players').append(tr);
 }
}
async function dashboard(){
 const epoch=++dashboardEpoch;
 const [m,p,o,l,a,d,ops]=await Promise.all([api('admin/metrics'),api(panelUrl('players')),api(panelUrl('orders')),api(panelUrl('leagues')),api(panelUrl('audit')),api(panelUrl('deletions')),api(panelUrl('tickets'))]);
 if(epoch!==dashboardEpoch)return;
 for(const [k,data] of Object.entries({players:p,orders:o,leagues:l,audit:a,deletions:d,tickets:ops}))showPage(k,data);
 const target=$('mobileAccess'),summary=$('flow');
 if(target&&summary&&ops.flow){
  const f=ops.flow,number=kind=>ops.counters.filter(x=>x.kind===kind).reduce((a,x)=>a+x.n,0);
  summary.textContent='Mechi zilizoanza '+f.started+' • zimekamilika '+f.completed+' • zinaendelea '+f.active+' • zimekatika '+f.cancelled+'. Walioacha kwenye mechi zilizokamilika '+number('forfeit')+' • makosa ya seva '+number('server')+'.';
  target.replaceChildren();
  const names={login:'Kuingia',register:'Usajili',verify:'Uthibitisho'};
  const reasons={200:'Seva imekubali',201:'Akaunti imefunguliwa',202:'Inasubiri uthibitisho',400:'Kagua taarifa',401:'Kuingia kumekataliwa',403:'Ruhusa imekataliwa',409:'Angalia kama akaunti ipo',429:'Majaribio mengi'};
  for(const entry of ops.counters.filter(x=>names[x.kind])){
   const li=document.createElement('li');
   li.textContent=[names[entry.kind],reasons[entry.code]||'Kagua hitilafu','HTTP '+entry.code,'Maombi '+entry.n,new Date(entry.latest*60000).toLocaleString()].join(' • ');
   target.append(li)
  }
  if(!target.children.length){const li=document.createElement('li');li.textContent='Hakuna majibu ya APK yaliyorekodiwa katika kipindi hiki.';target.append(li)}
 }
 $('ops').textContent=ops.audience.players+' wachezaji katika mechi zilizokamilika • '+ops.audience.repeatPlayers+' wamecheza zaidi ya mara moja. '+ops.games.map(g=>g.mode+' '+g.games).join(' • ');
 $('delays').textContent=ops.delayed+' maombi ya malipo yanasubiri kwa dakika 15 au zaidi.';
 $('tickets').replaceChildren();
 for(const t of ops.tickets){
  const tr=document.createElement('tr');
  for(const value of [t.id.slice(0,8),t.name,t.topic,t.order_id||'—',t.payment||'—']){
   const cell=document.createElement('td');cell.textContent=value;tr.append(cell)
  }
  const action=document.createElement('td');
  if(t.status==='closed')action.textContent='Imefungwa';
  else{
   const b=document.createElement('button');b.textContent=t.status==='open'?'Anza ukaguzi':'Funga ombi';
   b.onclick=async()=>{
    b.disabled=true;
    try{await api('admin/support',{id:t.id,status:t.status==='open'?'review':'closed'});await dashboard()}
    catch(err){status(err.message)}finally{b.disabled=false}
   };action.append(b)
  }
  tr.append(action);$('tickets').append(tr)
 }
 $('auth').hidden=true;$('dashboard').hidden=false;$('logout').hidden=false;
 $('paymentHealth').textContent=(o.enabled?'Maombi ya malipo yamewashwa.':'Maombi ya malipo yamezimwa.')+' Yanayosubiri uthibitisho • '+o.unresolved;
 const labels={users:'Akaunti',rooms:'Vyumba',live:'Wanaocheza sasa',completed:'Mechi kamili',coins:'AC Coins',orders:'Maagizo'};
 $('metrics').replaceChildren();for(const [k,v] of Object.entries(labels)){const card=document.createElement('article');card.className='stat';const l=document.createElement('span');l.textContent=v;const n=document.createElement('strong');n.textContent=m[k];card.append(l,n);$('metrics').append(card)}
 renderRows($('leagues'),l.events.map(e=>({...e,kind:e.friendly?'Friendly':'Ranked',opens:new Date(e.opens).toLocaleString(),closes:new Date(e.closes).toLocaleString()})),['title','mode','kind','opens','closes']);renderPlayers(p.players);renderRows($('deletions'),d.requests.map(r=>({...r,created:new Date(r.created).toLocaleString()})),['name','user_id','created','status']);renderRows($('audit'),a.events.map(e=>({...e,created:new Date(e.created).toLocaleString()})),['action','actor','detail','created']);renderRows($('orders'),o.orders,['id','amount','coins','status']);status('')
}
for(const [id,path] of [['login','login'],['setup','admin/setup']])$(id).addEventListener('submit',async e=>{e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;try{const d=await api(path,Object.fromEntries(new FormData(e.target)));e.target.reset();if(id==='login'&&d.role!=='admin'){await api('logout',{});throw Error('Akaunti hii si admin.')}await dashboard()}catch(err){status(err.message)}finally{button.disabled=false}});
$('league').addEventListener('submit',async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.target)),button=e.target.querySelector('button');button.disabled=true;try{d.friendly=d.friendly==='on';d.opens=new Date(d.opens).toISOString();d.closes=new Date(d.closes).toISOString();await api('admin/leagues',d);e.target.reset();await dashboard();status('Ligi imehifadhiwa.')}catch(err){status(err.message)}finally{button.disabled=false}});
$('refresh').onclick=()=>dashboard().catch(e=>status(e.message));
$('logout').onclick=async()=>{dashboardEpoch++;resetPages();hideRecovery();try{await api('logout',{});location.reload()}catch(e){status(e.message)}};
$('invitePlayer').addEventListener('submit',async e=>{e.preventDefault();const form=e.target,button=form.querySelector('button');button.disabled=true;$('inviteOutput').hidden=true;$('inviteCode').value='';try{const d=await api('admin/invites',Object.fromEntries(new FormData(form)));$('inviteCode').value=d.code;$('inviteOutput').hidden=false;form.reset();status('Mwaliko umepatikana. Tuma kwa faragha.')}catch(err){status(err.message)}finally{button.disabled=false}});
$('copyInvite').onclick=async()=>{try{await navigator.clipboard.writeText($('inviteCode').value);status('Msimbo umenakiliwa.')}catch{$('inviteCode').select();status('Chagua na nakili msimbo.')}};
$('moderationCancel').onclick=()=>{$('moderation').reset();$('moderation').hidden=true};
$('moderation').addEventListener('submit',async e=>{e.preventDefault();const form=e.target,button=$('moderationConfirm');button.disabled=true;try{const d=Object.fromEntries(new FormData(form));d.suspend=d.suspend==='true';await api('admin/moderate',d);form.reset();form.hidden=true;await dashboard();status('Hali ya akaunti imebadilishwa.')}catch(error){status(error.message)}finally{button.disabled=false}});
$('passwordChange').addEventListener('submit',async e=>{e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;try{await api('account/password',Object.fromEntries(new FormData(e.target)));hideRecovery();e.target.reset();status('Password imebadilishwa. Session za zamani zimefungwa.')}catch(error){status(error.message)}finally{button.disabled=false}});
api('health').then(s=>{
 $('inviteSection').hidden=s.registrationMode!=='invite';
 $('openSection').hidden=s.registrationMode!=='open';
 $('setupSection').hidden=!s.setupAvailable;
}).catch(()=>{});
dashboard().catch(()=>{});
