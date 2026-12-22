import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inspect } from '../../src/inspector.mjs';
import runExec from '../../src/exec.mjs';

export const OLD_VERSION = '4.17.15';
export const NEW_VERSION = '4.17.21';

// A real git repo in a temp folder, with lodash at the old version on main.
export async function createTargetRepo() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'night-watch-repo-'));
  const targetDir = path.join(tmpDir, 'target');
  const git = (...args) => runExec('git', args, { cwd: targetDir });
  const write = (file, content) => {
    const filePath = path.join(targetDir, file);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
  };
  const writePackageJson = dependencies => write('package.json', { name: 'test-target', version: '1.0.0', dependencies });

  fs.mkdirSync(path.join(targetDir, 'node_modules'), { recursive: true });
  writePackageJson({ lodash: OLD_VERSION });
  write('.gitignore', 'node_modules/\n');
  write('src/index.js', 'module.exports = {};\n');
  write('package-lock.json', {
    name: 'test-target',
    lockfileVersion: 2,
    packages: {
      '': { name: 'test-target', version: '1.0.0', dependencies: { lodash: OLD_VERSION } },
      'node_modules/lodash': { version: OLD_VERSION }
    }
  });
  await git('init');
  await git('branch', '-M', 'main');
  await git('config', 'user.name', 'Night Watch Test');
  await git('config', 'user.email', 'test@test.local');
  await git('add', '.');
  await git('commit', '-m', 'Initial commit');

  return { targetDir, git, write, writePackageJson, remove: () => fs.rmSync(tmpDir, { recursive: true, force: true }) };
}

// git is real. npm list and npm test answer as told, npm ci runs for real only when asked.
export function inspectUpdate(repo, { branch, tirionUsed = false, testsPass = true, realInstall = false }) {
  const exec = async (cmd, args, options) => {
    if (cmd === 'npm' && args.includes('list')) {
      return { code: 0, stdout: JSON.stringify({ dependencies: { lodash: { version: NEW_VERSION } } }), stderr: '' };
    }
    if (cmd === 'npm' && args.includes('test')) {
      return testsPass ? { code: 0, stdout: 'tests passed', stderr: '' } : { code: 1, stdout: '', stderr: 'Tests failed' };
    }
    if (cmd === 'npm' && !realInstall) {
      return { code: 0, stdout: '', stderr: '' };
    }
    return runExec(cmd, args, options);
  };
  return inspect({
    targetDir: repo.targetDir,
    decision: { package: 'lodash', version: NEW_VERSION },
    mechanic: { ok: true, branch, tirionUsed },
    exec,
    cfg: { SONAR_TOKEN: '', SONAR_PROJECT_KEY: '' }
  });
}
