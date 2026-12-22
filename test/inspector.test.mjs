import test from 'node:test';
import assert from 'node:assert';
import { inspect } from '../src/inspector.mjs';
import fs from 'node:fs';
import path from 'node:path';

test('inspect verifies changes, tests, commit and merge', async () => {
  const fakeExec = async (cmd, args) => {
    if (cmd === 'npm' && args.includes('list')) {
      return { code: 0, stdout: JSON.stringify({ dependencies: { lodash: { version: '4.17.21' } } }), stderr: '' };
    }
    if (cmd === 'npm' && args.includes('test')) {
      return { code: 0, stdout: 'All tests passed', stderr: '' };
    }
    if (cmd === 'git') {
      if (args.includes('status')) {
        return { code: 0, stdout: ' M package.json\n M src/index.js', stderr: '' };
      }
      if (args.includes('diff')) {
        return { code: 0, stdout: 'package.json\nsrc/index.js', stderr: '' };
      }
      if (args.includes('ls-files')) {
        return { code: 0, stdout: '', stderr: '' };
      }
      if (args.includes('rev-parse')) {
        return { code: 0, stdout: 'abcdef1928374\n', stderr: '' };
      }
      return { code: 0, stdout: '', stderr: '' };
    }
    return { code: 0, stdout: '', stderr: '' };
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const mechanic = { branch: 'night-watch/lodash-4.17.21', tirionUsed: false };
  const cfg = { SONAR_TOKEN: '', SONAR_PROJECT_KEY: '' };

  const result = await inspect({ targetDir: '.', decision, mechanic, exec: fakeExec, cfg });
  assert.strictEqual(result.outcome, 'updated');
  assert.strictEqual(result.sonar, 'not configured');
});

test('inspect rejects changes to test/ without Tirion usage', async () => {
  const fakeExec = async (cmd, args) => {
    if (cmd === 'npm' && args.includes('list')) {
      return { code: 0, stdout: JSON.stringify({ dependencies: { lodash: { version: '4.17.21' } } }), stderr: '' };
    }
    if (cmd === 'npm' && args.includes('test')) {
      return { code: 0, stdout: 'All tests passed', stderr: '' };
    }
    if (cmd === 'git') {
      if (args.includes('status')) {
        return { code: 0, stdout: ' M test/lodash.test.js', stderr: '' };
      }
      if (args.includes('diff')) {
        return { code: 0, stdout: 'test/lodash.test.js', stderr: '' };
      }
      if (args.includes('ls-files')) {
        return { code: 0, stdout: '', stderr: '' };
      }
      return { code: 0, stdout: '', stderr: '' };
    }
    return { code: 0, stdout: '', stderr: '' };
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const mechanic = { branch: 'night-watch/lodash-4.17.21', tirionUsed: false };
  const cfg = { SONAR_TOKEN: '', SONAR_PROJECT_KEY: '' };

  const result = await inspect({ targetDir: '.', decision, mechanic, exec: fakeExec, cfg });
  assert.strictEqual(result.outcome, 'needs_human');
  assert.ok(result.reason.includes('Changes to test/ require Tirion usage'));
});

test('inspect allows changes to test/ when Tirion was used', async () => {
  const fakeExec = async (cmd, args) => {
    if (cmd === 'npm' && args.includes('list')) {
      return { code: 0, stdout: JSON.stringify({ dependencies: { lodash: { version: '4.17.21' } } }), stderr: '' };
    }
    if (cmd === 'npm' && args.includes('test')) {
      return { code: 0, stdout: 'All tests passed', stderr: '' };
    }
    if (cmd === 'git') {
      if (args.includes('status')) {
        return { code: 0, stdout: ' M test/lodash.test.js', stderr: '' };
      }
      if (args.includes('diff')) {
        return { code: 0, stdout: 'test/lodash.test.js', stderr: '' };
      }
      if (args.includes('ls-files')) {
        return { code: 0, stdout: '', stderr: '' };
      }
      if (args.includes('rev-parse')) {
        return { code: 0, stdout: 'abcdef1928374\n', stderr: '' };
      }
      return { code: 0, stdout: '', stderr: '' };
    }
    return { code: 0, stdout: '', stderr: '' };
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const mechanic = { branch: 'night-watch/lodash-4.17.21', tirionUsed: true };
  const cfg = { SONAR_TOKEN: '', SONAR_PROJECT_KEY: '' };

  const result = await inspect({ targetDir: '.', decision, mechanic, exec: fakeExec, cfg });
  assert.strictEqual(result.outcome, 'updated');
});
