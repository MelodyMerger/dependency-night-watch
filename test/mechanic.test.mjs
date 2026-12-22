import test from 'node:test';
import assert from 'node:assert';
import { runMechanic } from '../src/mechanic.mjs';

test('runMechanic green minor update (Tirion not called)', async () => {
  const commands = [];
  const fakeExec = async (cmd, args) => {
    commands.push({ cmd, args });
    return { code: 0, stdout: '', stderr: '' };
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const scoutContent = [{ name: 'lodash', current: '4.17.15', type: 'dependencies' }];
  const result = await runMechanic({ targetDir: 'work/target', decision, scoutContent, exec: fakeExec });

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.tirionUsed, false);
  assert.ok(!commands.some(c => c.cmd === 'tirion'));
});

test('runMechanic red minor update (Tirion called, checks git reset, timeout, and Tirion args)', async () => {
  const commands = [];
  const fakeExec = async (cmd, args, options) => {
    commands.push({ cmd, args, options });
    if (cmd === 'npm' && args.includes('test')) {
      return { code: 1, stdout: 'stdout failure', stderr: 'stderr failure' };
    }
    return { code: 0, stdout: '', stderr: '' };
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const scoutContent = [{ name: 'lodash', current: '4.17.15', type: 'dependencies' }];
  const result = await runMechanic({ targetDir: 'work/target', decision, scoutContent, exec: fakeExec });

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.tirionUsed, true);
  
  // Check git reset
  assert.ok(commands.some(c => c.cmd === 'git' && c.args.includes('reset') && c.args.includes('--hard')));

  // Check Tirion command args and 12-minute timeout
  const tirionCmd = commands.find(c => c.cmd === 'tirion');
  assert.ok(tirionCmd);
  assert.strictEqual(tirionCmd.options.timeoutMs, 12 * 60 * 1000);
  assert.ok(tirionCmd.args.includes('--access') && tirionCmd.args.includes('auto'));
  assert.ok(tirionCmd.args.includes('--no-memory-auto-save'));
});

test('runMechanic major update (Tirion called even if tests pass)', async () => {
  const commands = [];
  const fakeExec = async (cmd, args) => {
    commands.push({ cmd, args });
    return { code: 0, stdout: '', stderr: '' };
  };

  const decision = { package: 'lodash', version: '5.0.0' };
  const scoutContent = [{ name: 'lodash', current: '4.17.15', type: 'dependencies' }];
  const result = await runMechanic({ targetDir: 'work/target', decision, scoutContent, exec: fakeExec });

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.tirionUsed, true);
  assert.ok(commands.some(c => c.cmd === 'tirion'));
});

test('runMechanic npm install failure', async () => {
  const fakeExec = async (cmd, args) => {
    if (cmd === 'npm' && args.includes('install') && args.includes('lodash@4.17.21')) {
      return { code: 1, stdout: '', stderr: 'npm ERR! peer dependency conflict' };
    }
    return { code: 0, stdout: '', stderr: '' };
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const scoutContent = [{ name: 'lodash', current: '4.17.15', type: 'dependencies' }];
  const result = await runMechanic({ targetDir: 'work/target', decision, scoutContent, exec: fakeExec });

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.tirionUsed, false);
  assert.ok(result.error.includes('npm install package failed'));
});

test('runMechanic unknown current version treated as major bump (Point 1)', async () => {
  const commands = [];
  const fakeExec = async (cmd, args) => {
    commands.push({ cmd, args });
    return { code: 0, stdout: '', stderr: '' };
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const scoutContent = []; // No current version
  const result = await runMechanic({ targetDir: 'work/target', decision, scoutContent, exec: fakeExec });

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.tirionUsed, true);
  assert.ok(commands.some(c => c.cmd === 'tirion'));
});

test('runMechanic joins stdout and stderr for Tirion test output (Point 2)', async () => {
  let capturedPrompt = '';
  const fakeExec = async (cmd, args) => {
    if (cmd === 'npm' && args.includes('test')) {
      return { code: 1, stdout: 'STDOUT_FAILURE', stderr: 'STDERR_FAILURE' };
    }
    if (cmd === 'tirion') {
      const promptIdx = args.indexOf('--prompt');
      if (promptIdx !== -1) {
        capturedPrompt = args[promptIdx + 1];
      }
    }
    return { code: 0, stdout: '', stderr: '' };
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const scoutContent = [{ name: 'lodash', current: '4.17.15', type: 'dependencies' }];
  await runMechanic({ targetDir: 'work/target', decision, scoutContent, exec: fakeExec });

  assert.ok(capturedPrompt.includes('STDOUT_FAILURE'));
  assert.ok(capturedPrompt.includes('STDERR_FAILURE'));
});
