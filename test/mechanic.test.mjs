import test from 'node:test';
import assert from 'node:assert';
import { runMechanic } from '../src/mechanic.mjs';

test('runMechanic performs git workflow and runs tirion with timeout', async () => {
  const commands = [];
  const fakeExec = async (cmd, args, options) => {
    commands.push({ cmd, args, options });
    if (cmd === 'git') {
      return { code: 0, stdout: '', stderr: '' };
    }
    if (cmd === 'tirion') {
      return { code: 0, stdout: 'Tirion update successful', stderr: '' };
    }
    return { code: 0, stdout: '', stderr: '' };
  };

  const decision = { package: 'lodash', version: '4.17.21', risk: 'high', reason: 'test' };
  const cfg = { TIRION_BIN: 'tirion', TIRION_MODEL: 'gemini-3.5-flash' };

  const result = await runMechanic({ targetDir: 'work/target', decision, exec: fakeExec, cfg });
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.branch, 'night-watch/lodash-4.17.21');
  assert.strictEqual(result.tirionSummary, 'Tirion update successful');
  assert.ok(commands.some(c => c.cmd === 'git' && c.args.includes('reset')));
  assert.ok(commands.some(c => c.cmd === 'tirion' && c.options?.timeoutMs === 12 * 60 * 1000));
  assert.ok(commands.some(c => c.cmd === 'tirion' && c.args.includes('--allow-network=registry.npmjs.org')));
  assert.ok(commands.some(c => c.cmd === 'tirion' && c.args.includes('--access') && c.args.includes('auto')));
  assert.ok(commands.some(c => c.cmd === 'tirion' && c.args.includes('--no-memory-auto-save')));
});
