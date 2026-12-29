// Offline evidence review. This does not publish builds or confer release approval.
import {readFileSync,realpathSync,statSync} from 'node:fs';
import {resolve,dirname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
export const required={
 onboarding:'devices',tutorial:'devices',boxing:'devices',racing:'devices',sprint:'devices',
 matchmaking:'staging',ranking:'staging',fairplay:'staging',reconnect:'devices',
 login:'devices',recovery:'staging',admin:'staging',security:'staging',peakLoad:'staging',
 wallet:'staging',paymentReceipt:'production',settlement:'production',support:'staging',analytics:'staging',
 androidLow:'devices',androidMid:'devices',androidHigh:'devices',ios:'devices',crashes:'devices',
 staging:'staging',androidSigning:'artifact',iosSigning:'artifact',restore:'isolated-restore',
 monitoring:'production',rollback:'staging',channelApproval:'review',criticalReview:'review'
};
const digest=v=>createHash('sha256').update(v).digest('hex');
const text=v=>typeof v==='string'&&v.trim().length>0;
export function inspect(doc,root){
 const issues=[];
 if(!/^[a-f0-9]{40}$/.test(doc.commit)||!text(doc.build))issues.push('candidate');
 if(!Array.isArray(doc.openCritical)||doc.openCritical.length)issues.push('critical findings');
 const seen=new Set();
 for(const [id,environment] of Object.entries(required)){
  try{
   const e=doc.results[id];
   if(e.status!=='PASS'||e.environment!==environment||e.build!==doc.build||e.commit!==doc.commit||
    !text(e.reviewer)||!text(e.observed)||!text(e.date)||!Number.isFinite(Date.parse(e.date))||Date.parse(e.date)>Date.now())throw Error();
   const p=realpathSync(resolve(root,e.file));
   if(!p.startsWith(realpathSync(root)+sep)||!statSync(p).isFile()||statSync(p).size===0||
      digest(readFileSync(p))!==e.sha256||seen.has(e.sha256))throw Error();
   seen.add(e.sha256);
  }catch{issues.push(id)}
 }
 return issues;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const path=process.argv[2];
 if(!path)throw Error('Pass the path to a private evidence manifest.');
 const blocked=inspect(JSON.parse(readFileSync(path,'utf8')),dirname(resolve(path)));
 console.log(JSON.stringify({decision:blocked.length?'NO-GO':'READY FOR HUMAN REVIEW',blocked},null,2));
 if(blocked.length)process.exitCode=1;
}
