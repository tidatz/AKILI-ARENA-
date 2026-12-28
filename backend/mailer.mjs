// Transactional email adapter. Disabled without explicit server-side credentials.
// No external messages are sent by tests; only the fixed verified provider endpoint is used.
export class ArenaMailer {
  constructor({key=process.env.RESEND_API_KEY,from=process.env.ARENA_EMAIL_FROM,fetcher=fetch}={}){
    this.key=key;this.from=from;this.fetcher=fetcher;this.enabled=Boolean(key&&from);
  }
  async send({email,subject,text}){
    if(!this.enabled)throw Error('Email provider not configured.');
    const response=await this.fetcher('https://api.resend.com/emails',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{Authorization:'Bearer '+this.key,'Content-Type':'application/json'},
      body:JSON.stringify({from:this.from,to:[email],subject,text})
    });
    if(!response.ok)throw Error('Email provider rejected request.');
  }
}
