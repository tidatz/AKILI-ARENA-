import { existsSync, mkdirSync, chmodSync, chownSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { createArena } from './server.mjs';

/**
 * Cloud startup. Do not silently fall back to an ephemeral disk or run the
 * public API as root. Railway mounts its storage as root at runtime.
 */
const onRailway = Boolean(process.env.RAILWAY_ENVIRONMENT_ID || process.env.RAILWAY_PROJECT_ID);
const requireVolume = onRailway || process.env.ARENA_REQUIRE_PERSISTENT === '1';
const volume = '/data';
const dataDir = requireVolume ? '/data/arena' : dirname(resolve(process.env.ARENA_DB || '/data/arena/arena.sqlite'));
const dbPath = resolve(process.env.ARENA_DB || dataDir + '/arena.sqlite');

function configuredVolume() {
  const points = readFileSync('/proc/self/mountinfo', 'utf8').split('\n');
  return points.some(line => line.split(' ')[4] === volume);
}
if (requireVolume) {
  if (onRailway && process.env.RAILWAY_VOLUME_MOUNT_PATH !== volume) {
    throw new Error('Persistent Railway volume must be mounted at /data.');
  }
  if (!configuredVolume()) throw new Error('Persistent volume missing; refusing ephemeral database.');
  if (!dbPath.startsWith(dataDir + sep)) throw new Error('ARENA_DB must be inside /data/arena/.');
  if (!/^\S+@\S+\.\S+$/.test(process.env.ARENA_ADMIN_EMAIL || '')) {
    throw new Error('Configure ARENA_ADMIN_EMAIL privately before deployment.');
  }
  if (process.env.ARENA_SECURE_COOKIE !== '1') throw new Error('Cloud deployments require Secure cookies.');
}
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
if (!statSync(dataDir).isDirectory()) throw new Error('Invalid data directory.');
if (typeof process.getuid === 'function' && process.getuid() === 0) {
  // The official Node alpine image's node account is UID/GID 1000.
  // Change ownership only of the application subfolder and known DB files.
  chownSync(dataDir, 1000, 1000);
  chmodSync(dataDir, 0o700);
  for (const path of [dbPath, dbPath + '-wal', dbPath + '-shm']) {
    if (existsSync(path)) { chownSync(path, 1000, 1000); chmodSync(path, 0o600); }
  }
  process.setgroups([]);
  process.setgid(1000);
  process.setuid(1000);
}
process.umask(0o077);
const app = createArena({ dbPath });
const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT.');
app.server.listen(port, '0.0.0.0', () => console.log('AKILI ARENA listening on port ' + port));
let stopping = false;
for (const signal of ['SIGTERM','SIGINT']) process.on(signal, () => {
  if (stopping) return;
  stopping = true;
  app.close();
  // Railway may terminate containers; unfinished entries are refunded on restart.
  setTimeout(() => process.exit(0), 8000).unref();
});

if (process.env.ARENA_CHECK_ABLINER === '1') {
  const { Abliner, checkAbliner } = await import('./abliner.mjs');
  const report = await checkAbliner(new Abliner(),
    'https://akili-arena-production.up.railway.app/api/webhooks/abliner');
  console.log('Arena payment check ' + JSON.stringify(report));
}

if(requireVolume){
  const {dailyRecoveryPoint}=await import('./recovery.mjs');
  let running=false;
  async function protect(){
    if(running||stopping)return;
    running=true;
    try{
      if(await dailyRecoveryPoint(dbPath))console.log('Arena local recovery point verified');
    }catch{console.error('Arena local recovery point failed. Check storage and integrity.')}
    finally{running=false}
  }
  await protect();
  setInterval(protect,3600000).unref();
}
