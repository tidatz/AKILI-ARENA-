// Local browser acceptance; require an installed Playwright/Chromium. No outbound mail or payments.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {createArena} from '../server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const password='Local-browser-only-2026';
const adminEmail='owner@example.invalid',adminInvite='a'.repeat(40);
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
async function check(mode){
 const sent=[];
 const app=createArena({dbPath:':memory:',registrationMode:mode,adminEmail,adminInvite,mailer:{enabled:mode==='verified',send:async d=>sent.push(d)},payments:{enabled:false}});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 try{
  let invite;
  if(mode==='invite'){
   const setup=await fetch(base+'/api/admin/setup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:adminEmail,password,invite:adminInvite})});
   assert.equal(setup.status,201);const cookie=setup.headers.get('set-cookie').split(';')[0];
   const response=await fetch(base+'/api/admin/invites',{method:'POST',headers:{'Content-Type':'application/json',cookie},body:JSON.stringify({email:mode+'@example.invalid'})});
   assert.equal(response.status,201);invite=(await response.json()).code;
  }
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/account.html#register');await page.locator('#register').waitFor({state:'visible'});
  await page.locator('#register input[name=name]').fill('Audit Browser');
  await page.locator('#register input[name=email]').fill(mode+'@example.invalid');
  await page.locator('#register input[name=password]').fill(password);
  if(invite){assert.equal(await page.locator('#inviteCode').isVisible(),true);await page.locator('#inviteCode').fill(invite)}
  else assert.equal(await page.locator('#inviteCode').isVisible(),false);
  await page.locator('#register button').click();
  if(mode==='verified'){
   await page.locator('#verifyRegistration').waitFor({state:'visible'});
   assert.equal(app.db.prepare('SELECT COUNT(*) n FROM credentials').get().n,0);
   await page.locator('#verifyRegistration input[name=code]').fill('a'.repeat(48));
   await page.locator('#verifyRegistration button[type=submit], #verifyRegistration button.primary').click();
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Invalid'));
   assert.equal(app.db.prepare('SELECT COUNT(*) n FROM credentials').get().n,0);
   const code=sent[0].text.match(/[a-f0-9]{48}/)[0];await page.locator('#verifyRegistration input[name=code]').fill(code);
   await page.locator('#verifyRegistration button.primary').click();
  }
  await page.locator('#manage').waitFor({state:'visible'});
  assert.match(await page.locator('#summary').textContent(),new RegExp(mode+'@example.invalid'));
  assert.match(await page.locator('#summary').textContent(),mode==='verified'?/Email imethibitishwa/:/Email haijathibitishwa/);
  await page.locator('#balance').waitFor({state:'visible'});await page.waitForFunction(()=>document.querySelector('#balance').textContent==='100 AC');
  assert.equal(await page.locator('#purchase').isVisible(),false);
  await page.locator('#logout').click();await page.locator('#access').waitFor({state:'visible'});
  await page.locator('#signInTab').click();await page.locator('#login input[name=email]').fill(mode+'@example.invalid');await page.locator('#login input[name=password]').fill(password);await page.locator('#login button').click();
  await page.locator('#manage').waitFor({state:'visible'});
  assert.deepEqual(errors,[]);
  console.log('PASS: '+mode+' signup -> account/wallet -> logout -> login (390x844 mobile browser)');
 }finally{await context.close();await new Promise(r=>{app.server.once('close',r);app.close()})}
}
try{for(const mode of ['open','invite','verified'])await check(mode)}finally{await browser.close()}
