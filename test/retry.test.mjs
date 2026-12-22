import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRetryingFetch } from '../src/retry.mjs';
import { getLogPath } from '../src/logger.mjs';

test('a dropped network connection is retried until it answers', async () => {
  let calls = 0;
  const waits = [];
  const baseFetch = async () => {
    calls++;
    if (calls <= 2) throw new Error('fetch failed');
    return new Response('ok', { status: 200 });
  };
  const retryingFetch = createRetryingFetch(baseFetch, async ms => { waits.push(ms); }, () => {});

  const response = await retryingFetch('https://example.test');

  assert.strictEqual(response.status, 200);
  assert.strictEqual(calls, 3);
  assert.deepStrictEqual(waits, [20000, 40000]);
});

test('tests write their log into a temp folder, never into the real runs folder', () => {
  assert.ok(process.env.WATCH_DATA_DIR.startsWith(os.tmpdir()));
  assert.strictEqual(getLogPath(), path.join(process.env.WATCH_DATA_DIR, 'runs', 'night-shift.log'));
  assert.notStrictEqual(fs.realpathSync(process.env.WATCH_DATA_DIR), process.cwd());
});
