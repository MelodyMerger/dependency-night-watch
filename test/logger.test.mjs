import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { log, getLogPath } from '../src/logger.mjs';

test('logger writes correctly formatted messages', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'night-watch-logger-'));
  const origWatchDataDir = process.env.WATCH_DATA_DIR;
  process.env.WATCH_DATA_DIR = tmpDir;
  try {
    const logPath = getLogPath();

    log('scout', 'Starting scout check');

    assert.ok(fs.existsSync(logPath), 'Log file should be created');
    const content = fs.readFileSync(logPath, 'utf8');
    assert.match(content, /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z \| scout \| Starting scout check/);
  } finally {
    process.env.WATCH_DATA_DIR = origWatchDataDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
