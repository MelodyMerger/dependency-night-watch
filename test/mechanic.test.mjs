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

test('runMechanic red minor update (Tirion called)', async () => {
  const commands = [];
  const fakeExec = async (cmd, args) => {
    commands.push({ cmd, args });
    if (cmd === 'npm' && args.includes('test')) {
      return { code: 1, stdout: '', stderr: 'Tests failed' };
    }
    return { code: 0, stdout: '', stderr: '' };
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const scoutContent = [{ name: 'lodash', current: '4.17.15', type: 'dependencies' }];
  const result = await runMechanic({ targetDir: 'work/target', decision, scoutContent, exec: fakeExec });

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.tirionUsed, true);
  assert.ok(commands.some(c => c.cmd === 'tirion'));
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
