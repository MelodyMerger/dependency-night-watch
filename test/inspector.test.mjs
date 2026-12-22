import test from 'node:test';
import assert from 'node:assert';
import { inspect } from '../src/inspector.mjs';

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
  const mechanic = { branch: 'night-watch/lodash-4.17.21' };
  const cfg = { SONAR_TOKEN: '', SONAR_PROJECT_KEY: '' };

  const result = await inspect({ targetDir: '.', decision, mechanic, exec: fakeExec, cfg });
  assert.strictEqual(result.outcome, 'updated');
  assert.strictEqual(result.sonar, 'not configured');
});
