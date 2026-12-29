import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {required,inspect} from './gate.mjs';
test('Fail closed on omissions, unresolved defects, wrong environment, stale builds and modified files',()=>{
 const dir=mkdtempSync(join(tmpdir(),'aa-gate-'));
 try{
  const doc={build:'synthetic',commit:'b'.repeat(40),openCritical:[],results:{}};
  assert.equal(inspect(doc,dir).length,Object.keys(required).length);
  for(const [id,environment] of Object.entries(required)){
   writeFileSync(join(dir,id),id);
   doc.results[id]={build:doc.build,commit:doc.commit,status:'PASS',reviewer:'test',observed:'test',environment,date:'2026-01-01',file:id,sha256:createHash('sha256').update(id).digest('hex')};
  }
  assert.deepEqual(inspect(doc,dir),[]);
  doc.openCritical.push('LOGIN');
  doc.results.ios.environment='emulator';
  doc.results.peakLoad.build='old';
  writeFileSync(join(dir,'racing'),'changed');
  delete doc.results.monitoring;
  assert.deepEqual(inspect(doc,dir).sort(),['critical findings','ios','monitoring','peakLoad','racing']);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
