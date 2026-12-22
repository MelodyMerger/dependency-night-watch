import test from 'node:test';
import assert from 'node:assert';
import { inspect } from '../src/inspector.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import runExec from '../src/exec.mjs';

async function setupTestRepo(prefix) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const targetDir = path.join(tmpDir, 'target');
  fs.mkdirSync(targetDir, { recursive: true });

  await runExec('git', ['init'], { cwd: targetDir });
  await runExec('git', ['branch', '-M', 'main'], { cwd: targetDir });
  await runExec('git', ['config', 'user.name', 'Inspector Test'], { cwd: targetDir });
  await runExec('git', ['config', 'user.email', 'insp@test.local'], { cwd: targetDir });

  fs.writeFileSync(path.join(targetDir, 'package.json'), JSON.stringify({
    name: 'test-target',
    version: '1.0.0',
    dependencies: { lodash: '4.17.15' }
  }, null, 2));
  fs.writeFileSync(path.join(targetDir, '.gitignore'), 'node_modules/\n');
  fs.writeFileSync(path.join(targetDir, 'package-lock.json'), JSON.stringify({
    name: 'test-target',
    lockfileVersion: 2,
    packages: {
      "": { name: "test-target", version: "1.0.0", dependencies: { lodash: "4.17.15" } },
      "node_modules/lodash": { version: "4.17.15" }
    }
  }, null, 2));
  fs.mkdirSync(path.join(targetDir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(targetDir, 'src/index.js'), 'module.exports = {};\n');
  fs.mkdirSync(path.join(targetDir, 'node_modules'), { recursive: true });

  await runExec('git', ['add', '.'], { cwd: targetDir });
  await runExec('git', ['commit', '-m', 'Initial commit'], { cwd: targetDir });
  return { tmpDir, targetDir };
}

test('inspect verifies changes, tests, commit and merge', async () => {
  const { tmpDir, targetDir } = await setupTestRepo('night-watch-insp-1-');
  const branch = 'night-watch/lodash-4.17.21';
  await runExec('git', ['checkout', '-b', branch], { cwd: targetDir });

  fs.writeFileSync(path.join(targetDir, 'package.json'), JSON.stringify({
    name: 'test-target',
    version: '1.0.0',
    dependencies: { lodash: '4.17.21' }
  }, null, 2));
  fs.writeFileSync(path.join(targetDir, 'src/index.js'), 'module.exports = { updated: true };\n');

  const inspectorExec = async (cmd, args, options) => {
    if (cmd === 'npm' && args.includes('list')) {
      return { code: 0, stdout: JSON.stringify({ dependencies: { lodash: { version: '4.17.21' } } }), stderr: '' };
    }
    if (cmd === 'npm' && args.includes('test')) {
      return { code: 0, stdout: 'All tests passed', stderr: '' };
    }
    return runExec(cmd, args, options);
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const mechanic = { branch, tirionUsed: false };
  const cfg = { SONAR_TOKEN: '', SONAR_PROJECT_KEY: '' };

  const result = await inspect({ targetDir, decision, mechanic, exec: inspectorExec, cfg });
  assert.strictEqual(result.outcome, 'updated');
  assert.strictEqual(result.sonar, 'not configured');

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('inspect rejects changes to test/ and requires human review, keeping branch', async () => {
  const { tmpDir, targetDir } = await setupTestRepo('night-watch-insp-2-');
  const branch = 'night-watch/lodash-4.17.21';
  await runExec('git', ['checkout', '-b', branch], { cwd: targetDir });

  fs.writeFileSync(path.join(targetDir, 'package.json'), JSON.stringify({
    name: 'test-target',
    version: '1.0.0',
    dependencies: { lodash: '4.17.21' }
  }, null, 2));
  fs.mkdirSync(path.join(targetDir, 'test'), { recursive: true });
  fs.writeFileSync(path.join(targetDir, 'test/lodash.test.js'), '// test change\n');

  const inspectorExec = async (cmd, args, options) => {
    if (cmd === 'npm' && args.includes('list')) {
      return { code: 0, stdout: JSON.stringify({ dependencies: { lodash: { version: '4.17.21' } } }), stderr: '' };
    }
    if (cmd === 'npm' && args.includes('test')) {
      return { code: 0, stdout: 'All tests passed', stderr: '' };
    }
    return runExec(cmd, args, options);
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const mechanic = { branch, tirionUsed: false };
  const cfg = { SONAR_TOKEN: '', SONAR_PROJECT_KEY: '' };

  const result = await inspect({ targetDir, decision, mechanic, exec: inspectorExec, cfg });
  assert.strictEqual(result.outcome, 'needs_human');
  assert.ok(result.reason.includes('the change edits tests, a person must check it'));
  assert.strictEqual(result.branch, branch);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('inspect never merges changes to test/ automatically even when Tirion was used', async () => {
  const { tmpDir, targetDir } = await setupTestRepo('night-watch-insp-3-');
  const branch = 'night-watch/lodash-4.17.21';
  await runExec('git', ['checkout', '-b', branch], { cwd: targetDir });

  fs.writeFileSync(path.join(targetDir, 'package.json'), JSON.stringify({
    name: 'test-target',
    version: '1.0.0',
    dependencies: { lodash: '4.17.21' }
  }, null, 2));
  fs.mkdirSync(path.join(targetDir, 'test'), { recursive: true });
  fs.writeFileSync(path.join(targetDir, 'test/lodash.test.js'), '// test change\n');

  const inspectorExec = async (cmd, args, options) => {
    if (cmd === 'npm' && args.includes('list')) {
      return { code: 0, stdout: JSON.stringify({ dependencies: { lodash: { version: '4.17.21' } } }), stderr: '' };
    }
    if (cmd === 'npm' && args.includes('test')) {
      return { code: 0, stdout: 'All tests passed', stderr: '' };
    }
    return runExec(cmd, args, options);
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const mechanic = { branch, tirionUsed: true };
  const cfg = { SONAR_TOKEN: '', SONAR_PROJECT_KEY: '' };

  const result = await inspect({ targetDir, decision, mechanic, exec: inspectorExec, cfg });
  assert.strictEqual(result.outcome, 'needs_human');
  assert.ok(result.reason.includes('the change edits tests, a person must check it'));
  assert.strictEqual(result.branch, branch);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('inspect rejects package.json with unauthorized dependency change or addition', async () => {
  const { tmpDir, targetDir } = await setupTestRepo('night-watch-insp-4-');
  const branch = 'night-watch/lodash-4.17.21';
  await runExec('git', ['checkout', '-b', branch], { cwd: targetDir });

  fs.writeFileSync(path.join(targetDir, 'package.json'), JSON.stringify({
    name: 'test-target',
    version: '1.0.0',
    dependencies: { lodash: '4.17.21', express: '4.18.0' }
  }, null, 2));

  const inspectorExec = async (cmd, args, options) => {
    if (cmd === 'npm' && args.includes('list')) {
      return { code: 0, stdout: JSON.stringify({ dependencies: { lodash: { version: '4.17.21' } } }), stderr: '' };
    }
    if (cmd === 'npm' && args.includes('test')) {
      return { code: 0, stdout: 'All tests passed', stderr: '' };
    }
    return runExec(cmd, args, options);
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const mechanic = { branch, tirionUsed: false };
  const cfg = { SONAR_TOKEN: '', SONAR_PROJECT_KEY: '' };

  const result = await inspect({ targetDir, decision, mechanic, exec: inspectorExec, cfg });
  assert.strictEqual(result.outcome, 'needs_human');
  assert.ok(result.reason.includes('Unauthorized dependency added') || result.reason.includes('Dependency version changed'));

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('inspect rejects unreadable or invalid package.json', async () => {
  const { tmpDir, targetDir } = await setupTestRepo('night-watch-insp-5-');
  const branch = 'night-watch/lodash-4.17.21';
  await runExec('git', ['checkout', '-b', branch], { cwd: targetDir });

  fs.writeFileSync(path.join(targetDir, 'package.json'), 'INVALID JSON');

  const inspectorExec = async (cmd, args, options) => {
    if (cmd === 'npm' && args.includes('list')) {
      return { code: 0, stdout: JSON.stringify({ dependencies: { lodash: { version: '4.17.21' } } }), stderr: '' };
    }
    if (cmd === 'npm' && args.includes('test')) {
      return { code: 0, stdout: 'All tests passed', stderr: '' };
    }
    return runExec(cmd, args, options);
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const mechanic = { branch, tirionUsed: false };
  const cfg = { SONAR_TOKEN: '', SONAR_PROJECT_KEY: '' };

  const result = await inspect({ targetDir, decision, mechanic, exec: inspectorExec, cfg });
  assert.strictEqual(result.outcome, 'needs_human');
  assert.ok(result.reason.includes('Failed to read or parse package.json'));

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
