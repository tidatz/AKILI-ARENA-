import { createHmac, timingSafeEqual } from 'node:crypto';
export const PACKS=Object.freeze({small:{id:'small',amount:1000,coins:100},medium:{id:'medium',amount:2500,coins:270},large:{id:'large',amount:5000,coins:560}});
const sign=(secret,timestamp,raw)=>createHmac('sha256',secret).update(timestamp+'.').update(raw).digest('hex');
export function verifyWebhook(headers,raw,secret,now=Date.now()){
  const stamp=headers['x-webhook-timestamp'],signature=headers['x-webhook-signature'];
  if(!secret||typeof stamp!=='string'||!/^\d{10}$/.test(stamp)||Math.abs(now/1000-Number(stamp))>300||typeof signature!=='string'||!/^([a-f0-9]{64})$/i.test(signature))return false;
  return timingSafeEqual(Buffer.from(sign(secret,stamp,raw),'hex'),Buffer.from(signature,'hex'));
}
export class Abliner {
 constructor({key=process.env.ABLINER_API_KEY,secret=process.env.ABLINER_WEBHOOK_SECRET,callback=process.env.ABLINER_CALLBACK_URL,enabled=process.env.ABLINER_ENABLED==='1',fetcher=fetch}={}){
   this.key=key;this.secret=secret;this.callback=callback;this.fetcher=fetcher;
   this.enabled=Boolean(enabled&&key&&secret&&callback&&/^https:\/\//.test(callback));
 }
 async call(path,options={}){
   if(!this.enabled)throw Error('Payment integration disabled');
   const r=await this.fetcher('https://abliner.net/api/v1'+path,{...options,headers:{Authorization:'Bearer '+this.key,'Content-Type':'application/json',...options.headers},signal:AbortSignal.timeout(12000)});
   const result=await r.json();if(!r.ok||result.status!=='success')throw Error('Provider request was not confirmed');return result.data;
 }
 async deposit(id,amount,phone){
   const raw=JSON.stringify({amount,method:'mobile',currency:'TZS',phone,reference:id,callback_url:this.callback});
   const ts=String(Math.floor(Date.now()/1000));
   return this.call('/deposits',{method:'POST',body:raw,headers:{'Idempotency-Key':id,'x-abliner-timestamp':ts,'x-abliner-signature':sign(this.secret,ts,raw)}});
 }
 async lookup(id){const rows=await this.call('/transactions?customer_reference='+encodeURIComponent(id));return Array.isArray(rows)?rows.find(x=>x.customer_reference===id):null}
}

// Explicit deployment diagnostic. Never log provider responses, balances or keys.
export async function checkAbliner(client, expectedCallback) {
  const report = {
    checkout: client.enabled ? 'on' : 'off',
    callback: client.callback === expectedCallback,
    secretFormat: /^whsec_\S+$/.test(client.secret || ''),
    keyFormat: /^tsl_live_\S+$/.test(client.key || ''),
    auth: 'skipped'
  };
  if (!client.key || /\s/.test(client.key)) return report;
  try {
    const response = await client.fetcher('https://abliner.net/api/v1/balance', {
      method:'GET', redirect:'error', signal:AbortSignal.timeout(8000),
      headers:{Authorization:'Bearer '+client.key, Accept:'application/json'}
    });
    if (!response.ok) {
      report.auth = 'http_' + response.status;
      await response.body?.cancel();
    } else {
      const result = await response.json();
      report.auth = result?.status === 'success' && result.data && typeof result.data === 'object'
        ? 'accepted' : 'unconfirmed';
    }
  } catch { report.auth = 'unreachable_or_invalid_response'; }
  return report;
}
