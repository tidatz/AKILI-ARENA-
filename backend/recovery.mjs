// Keep snapshots outside public/. Restore only to a new path with the service stopped.
import { DatabaseSync, backup } from 'node:sqlite';
import { existsSync, mkdirSync, chmodSync, linkSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export function check(db) {
  if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
      db.prepare('PRAGMA foreign_key_check').get()) throw Error('Snapshot integrity failure');
  if (db.prepare('SELECT u.id FROM users u LEFT JOIN ledger l ON l.user_id=u.id GROUP BY u.id HAVING u.coins<>COALESCE(SUM(l.delta),0) LIMIT 1').get())
    throw Error('Wallet and ledger disagree');
}
export async function snapshot(source, destination, restore=false) {
  if (!existsSync(source)) throw Error('Missing source');
  const target=resolve(destination);
  for(const suffix of ['', '-wal', '-shm','-journal'])if(existsSync(target+suffix))throw Error('Destination must be new');
  mkdirSync(dirname(target),{recursive:true,mode:0o700});
  const temp=target+'.'+randomUUID()+'.tmp';
  const input=new DatabaseSync(source,{readOnly:true});
  try {
    await backup(input,temp);
    chmodSync(temp,0o600);
    const output=new DatabaseSync(temp);
    try {
      output.exec('PRAGMA journal_mode=DELETE; PRAGMA foreign_keys=ON;');
      check(output);
      if(restore){
        // A snapshot must not reactivate login sessions, pending signups or invitations.
        output.exec('BEGIN IMMEDIATE; DELETE FROM sessions; DELETE FROM recovery_codes; DELETE FROM access_invites; DELETE FROM pending_registration; COMMIT;');
        check(output);
      }
    } finally {output.close()}
    linkSync(temp,target); // exclusive publication, never overwrite a live wallet
  } finally {
    input.close();
    for(const suffix of ['', '-wal','-shm','-journal'])rmSync(temp+suffix,{force:true});
  }
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  process.umask(0o077);
  const [mode,source,dest]=process.argv.slice(2);
  if(!['backup','restore'].includes(mode)||!source||!dest)throw Error('node recovery.mjs backup|restore SOURCE NEW_DESTINATION');
  await snapshot(source,dest,mode==='restore');
  console.log('Database integrity, references and wallet balances verified.');
}

// Local recovery points are a supplement, not a substitute for independent storage.
// Store no usable session, invite or recovery hashes. Never replace the live DB.
export async function dailyRecoveryPoint(source,day=new Date().toISOString().slice(0,10)){
  const {readdirSync,statfsSync,statSync}=await import('node:fs');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Invalid backup date');
  const dir=resolve(dirname(source),'recovery-points');
  mkdirSync(dir,{recursive:true,mode:0o700});
  const target=resolve(dir,'arena-'+day+'.sqlite');
  if(existsSync(target))return false;
  const space=statfsSync(dir);
  const bytes=statSync(source).size+(existsSync(source+'-wal')?statSync(source+'-wal').size:0);
  if(space.bavail*space.bsize<bytes*4+64*1024*1024)throw Error('Not enough recovery space');
  await snapshot(source,target,true);
  const points=readdirSync(dir).filter(f=>/^arena-\d{4}-\d{2}-\d{2}\.sqlite$/.test(f)).sort();
  for(const old of points.slice(0,-3))rmSync(resolve(dir,old));
  return true;
}
