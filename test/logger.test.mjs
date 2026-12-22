import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { log, getLogPath } from '../src/logger.mjs';

test('logger writes correctly formatted messages', () => {
  const logPath = getLogPath();
  // Ensure clean state
  if (fs.existsSync(logPath)) {
    fs.unlinkSync(logPath);
  }

  log('scout', 'Starting scout check');

  assert.ok(fs.existsSync(logPath), 'Log file should be created');
  const content = fs.readFileSync(logPath, 'utf8');
  assert.match(content, /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z \| scout \| Starting scout check/);

  // Clean up
  fs.unlinkSync(logPath);
});
