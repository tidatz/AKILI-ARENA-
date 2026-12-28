import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const entry = fileURLToPath(new URL('../bootstrap.mjs', import.meta.url));
test('Railway startup refuses missing persistent mount configuration', () => {
  const env = { ...process.env, RAILWAY_PROJECT_ID:'qa-test' };
  delete env.RAILWAY_VOLUME_MOUNT_PATH;
  const result = spawnSync(process.execPath, [entry], { env, encoding:'utf8', timeout:5000 });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Persistent Railway volume must be mounted at \/data/);
});
test('Railway startup refuses a declared but absent actual volume', () => {
  const result = spawnSync(process.execPath, [entry], { env:{...process.env, RAILWAY_PROJECT_ID:'qa-test', RAILWAY_VOLUME_MOUNT_PATH:'/data'}, encoding:'utf8', timeout:5000 });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Persistent volume missing; refusing ephemeral database/);
});
