import test from 'node:test';
import assert from 'node:assert/strict';
import { Abliner, checkAbliner } from '../abliner.mjs';

test('Read-only payment check works with checkout disabled and omits sensitive fields',async()=>{
  const callback='https://example.invalid/callback';
  let calls=0;
  const client=new Abliner({enabled:false,callback,key:'tsl_live_dummy',secret:'whsec_dummy',fetcher:async(url,o)=>{
    calls++;
    assert.equal(url,'https://abliner.net/api/v1/balance');
    assert.equal(o.method,'GET');
    assert.equal(o.redirect,'error');
    assert.equal(o.headers.Authorization,'Bearer tsl_live_dummy');
    return Response.json({status:'success',data:{balance:5000}});
  }});
  assert.deepEqual(await checkAbliner(client,callback),{auth:'accepted',keyFormat:true,secretFormat:true,checkout:'off',callback:true});
  assert.equal(calls,1);
  assert.equal(client.enabled,false);
});
test('Failed provider check reports only a status',async()=>{
  const client=new Abliner({enabled:false,callback:'',key:'demo',secret:'',fetcher:async()=>new Response('private',{status:401})});
  assert.deepEqual(await checkAbliner(client,'https://example.invalid'),{auth:'http_401',keyFormat:false,secretFormat:false,checkout:'off',callback:false});
  client.fetcher=async()=>{throw Error('private')};
  assert.equal((await checkAbliner(client,'x')).auth,'unreachable_or_invalid_response');
  client.key='';
  assert.equal((await checkAbliner(client,'x')).auth,'skipped');
});
