import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { inspect } from '../src/inspector.mjs';
import runExec from '../src/exec.mjs';

async function setupTestRepo(prefix) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const targetDir = path.join(tmpDir, 'target');
  fs.mkdirSync(targetDir, { recursive: true });

  // Init real git repo
  await runExec('git', ['init'], { cwd: targetDir });
  await runExec('git', ['branch', '-M', 'main'], { cwd: targetDir });
  await runExec('git', ['config', 'user.name', 'Integration Test'], { cwd: targetDir });
  await runExec('git', ['config', 'user.email', 'int@test.local'], { cwd: targetDir });

  // Create package.json and initial commit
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

test('integration test: inspect commits, merges to main and leaves a clean tree on success, and cleans up on failure', async () => {
  const { tmpDir, targetDir } = await setupTestRepo('night-watch-int-');

  // Create a feature branch
  const branch = 'night-watch/lodash-4.17.21';
  await runExec('git', ['checkout', '-b', branch], { cwd: targetDir });

  // Update package.json version
  fs.writeFileSync(path.join(targetDir, 'package.json'), JSON.stringify({
    name: 'test-target',
    version: '1.0.0',
    dependencies: { lodash: '4.17.21' }
  }, null, 2));

  // Custom fakeExec that intercepts npm list and npm test, but uses real git exec for git commands
  const integrationExec = async (cmd, args, options) => {
    if (cmd === 'npm' && args.includes('list')) {
      return { code: 0, stdout: JSON.stringify({ dependencies: { lodash: { version: '4.17.21' } } }), stderr: '' };
    }
    if (cmd === 'npm' && args.includes('test') || cmd === 'npm' && args.includes('ci')) {
      return { code: 0, stdout: 'tests passed', stderr: '' };
    }
    return runExec(cmd, args, options);
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const mechanicResult = { ok: true, branch };
  const cfg = { SONAR_TOKEN: '', SONAR_PROJECT_KEY: '' };

  const result = await inspect({ targetDir, decision, mechanic: mechanicResult, exec: integrationExec, cfg });

  assert.strictEqual(result.outcome, 'updated');
  assert.ok(result.commit, 'Should return commit sha');

  // Verify tree is clean and on main
  const branchRes = await runExec('git', ['branch', '--show-current'], { cwd: targetDir });
  assert.strictEqual(branchRes.stdout.trim(), 'main');

  const statusRes = await runExec('git', ['status', '--porcelain'], { cwd: targetDir });
  assert.strictEqual(statusRes.stdout.trim(), '', 'Git tree should be clean');

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('integration test: failed update leaves main unchanged and cleans up branch', async () => {
  const { tmpDir, targetDir } = await setupTestRepo('night-watch-fail-');

  const branch = 'night-watch/lodash-fail-4.17.21';
  await runExec('git', ['checkout', '-b', branch], { cwd: targetDir });

  const integrationExec = async (cmd, args, options) => {
    if (cmd === 'npm' && args.includes('list')) {
      return { code: 0, stdout: JSON.stringify({ dependencies: { lodash: { version: '4.17.21' } } }), stderr: '' };
    }
    if (cmd === 'npm' && args.includes('test')) {
      return { code: 1, stdout: '', stderr: 'Tests failed' };
    }
    return runExec(cmd, args, options);
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const mechanicResult = { ok: true, branch };
  const cfg = { SONAR_TOKEN: '', SONAR_PROJECT_KEY: '' };

  const result = await inspect({ targetDir, decision, mechanic: mechanicResult, exec: integrationExec, cfg });

  assert.strictEqual(result.outcome, 'needs_human');

  // Verify we are back on main and clean
  const branchRes = await runExec('git', ['branch', '--show-current'], { cwd: targetDir });
  assert.strictEqual(branchRes.stdout.trim(), 'main');

  const statusRes = await runExec('git', ['status', '--porcelain'], { cwd: targetDir });
  assert.strictEqual(statusRes.stdout.trim(), '', 'Main tree should be clean');

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('integration test: inspect handles crash after merge (main already contains update)', async () => {
  const { tmpDir, targetDir } = await setupTestRepo('night-watch-merged-');

  fs.writeFileSync(path.join(targetDir, 'package.json'), JSON.stringify({
    name: 'test-target',
    version: '1.0.0',
    dependencies: { lodash: '4.17.21' }
  }, null, 2));
  await runExec('git', ['add', 'package.json'], { cwd: targetDir });
  await runExec('git', ['commit', '-m', 'Update lodash to 4.17.21 on main'], { cwd: targetDir });

  const integrationExec = async (cmd, args, options) => {
    if (cmd === 'npm' && args.includes('list')) {
      return { code: 0, stdout: JSON.stringify({ dependencies: { lodash: { version: '4.17.21' } } }), stderr: '' };
    }
    if (cmd === 'npm' && args.includes('test')) {
      return { code: 0, stdout: 'tests passed', stderr: '' };
    }
    return runExec(cmd, args, options);
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const mechanicResult = { ok: true, branch: 'night-watch/lodash-4.17.21' };
  const cfg = { SONAR_TOKEN: '', SONAR_PROJECT_KEY: '' };

  const result = await inspect({ targetDir, decision, mechanic: mechanicResult, exec: integrationExec, cfg });

  assert.strictEqual(result.outcome, 'updated');
  assert.ok(result.commit);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('integration test: inspect handles crash after commit before merge (clean tree, branch ahead of main)', async () => {
  const { tmpDir, targetDir } = await setupTestRepo('night-watch-committed-');

  const branch = 'night-watch/lodash-4.17.21';
  await runExec('git', ['checkout', '-b', branch], { cwd: targetDir });

  fs.writeFileSync(path.join(targetDir, 'package.json'), JSON.stringify({
    name: 'test-target',
    version: '1.0.0',
    dependencies: { lodash: '4.17.21' }
  }, null, 2));
  await runExec('git', ['add', 'package.json'], { cwd: targetDir });
  await runExec('git', ['commit', '-m', 'Update lodash to 4.17.21'], { cwd: targetDir });

  const integrationExec = async (cmd, args, options) => {
    if (cmd === 'npm' && args.includes('list')) {
      return { code: 0, stdout: JSON.stringify({ dependencies: { lodash: { version: '4.17.21' } } }), stderr: '' };
    }
    if (cmd === 'npm' && args.includes('test')) {
      return { code: 0, stdout: 'tests passed', stderr: '' };
    }
    return runExec(cmd, args, options);
  };

  const decision = { package: 'lodash', version: '4.17.21' };
  const mechanicResult = { ok: true, branch };
  const cfg = { SONAR_TOKEN: '', SONAR_PROJECT_KEY: '' };

  const result = await inspect({ targetDir, decision, mechanic: mechanicResult, exec: integrationExec, cfg });

  assert.strictEqual(result.outcome, 'updated');
  assert.ok(result.commit);

  const branchRes = await runExec('git', ['branch', '--show-current'], { cwd: targetDir });
  assert.strictEqual(branchRes.stdout.trim(), 'main');

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
