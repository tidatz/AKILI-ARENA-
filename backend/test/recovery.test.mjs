import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createArena } from '../server.mjs';
import { snapshot } from '../recovery.mjs';
import { DatabaseSync } from 'node:sqlite';

test('Online SQLite backup preserves WAL data, restore revokes sessions and refuses overwrite',async()=>{
  const root=mkdtempSync(join(tmpdir(),'aa-drill-'));
  const file=join(root,'live.sqlite'), copy=join(root,'copy.sqlite'), restored=join(root,'restored.sqlite');
  const app=createArena({dbPath:file,registrationMode:'open'});
  await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  try{
    const url='http://127.0.0.1:'+app.server.address().port+'/api/';
    const res=await fetch(url+'register',{method:'POST',body:JSON.stringify({email:'test@example.invalid',name:'Wallet Test',password:'temporary-test-password'})});
    assert.equal(res.status,201);
    const {token}=await res.json();
    assert.equal((await fetch(url+'daily',{method:'POST',headers:{Authorization:'Bearer '+token},body:'{}'})).status,200);
    await snapshot(file,copy);
    await snapshot(copy,restored,true);
    await assert.rejects(snapshot(copy,file,true),/must be new/);
    assert.equal(statSync(restored).mode&0o777,0o600);
    const db=new DatabaseSync(restored);
    try{
      assert.equal(db.prepare('SELECT coins FROM users').get().coins,120);
      assert.equal(db.prepare('SELECT COUNT(*) n FROM sessions').get().n,0);
      assert.equal(db.prepare('SELECT COUNT(*) n FROM ledger').get().n,2);
    }finally{db.close()}
    assert.equal(app.db.prepare('SELECT COUNT(*) n FROM sessions').get().n,1);
    app.db.exec('UPDATE users SET coins=300');
    await assert.rejects(snapshot(file,join(root,'bad.sqlite')),/disagree/);
    assert.equal(existsSync(join(root,'bad.sqlite')),false);
  }finally{
    await new Promise(r=>{app.server.once('close',r);app.close()});
    rmSync(root,{recursive:true,force:true});
  }
});
