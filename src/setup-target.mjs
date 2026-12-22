import fs from 'node:fs';
import path from 'node:path';
import config from './config.mjs';
import { runExec } from './exec.mjs';

async function setupTarget() {
  const targetDir = config.TARGET_DIR;
  const demoDir = path.resolve('demo-target');

  if (fs.existsSync(targetDir)) {
    const files = fs.readdirSync(targetDir);
    if (files.length > 0 || fs.existsSync(path.join(targetDir, '.git'))) {
      console.error(`Error: Target directory ${targetDir} already exists and is not empty. Refusing to overwrite.`);
      process.exit(1);
    }
  }

  console.log(`Copying demo-target to ${targetDir}...`);
  fs.mkdirSync(targetDir, { recursive: true });
  fs.cpSync(demoDir, targetDir, { recursive: true });

  console.log('Initializing git repository...');
  let res = await runExec('git', ['init'], { cwd: targetDir });
  if (res.code !== 0) {
    console.error('git init failed:', res.stderr || res.stdout);
    process.exit(res.code);
  }
  res = await runExec('git', ['branch', '-M', 'main'], { cwd: targetDir });
  if (res.code !== 0) {
    console.error('git branch failed:', res.stderr || res.stdout);
    process.exit(res.code);
  }

  res = await runExec('git', ['config', 'user.name', 'Night Watch Agent'], { cwd: targetDir });
  if (res.code !== 0) {
    console.error('git config name failed:', res.stderr || res.stdout);
    process.exit(res.code);
  }
  res = await runExec('git', ['config', 'user.email', 'night-watch@local'], { cwd: targetDir });
  if (res.code !== 0) {
    console.error('git config email failed:', res.stderr || res.stdout);
    process.exit(res.code);
  }

  console.log('Running npm install in target...');
  const installRes = await runExec('npm', ['install'], { cwd: targetDir });
  if (installRes.code !== 0) {
    console.error('npm install failed:', installRes.stderr || installRes.stdout);
    process.exit(installRes.code);
  }

  console.log('Making initial commit...');
  res = await runExec('git', ['add', '.'], { cwd: targetDir });
  if (res.code !== 0) {
    console.error('git add failed:', res.stderr || res.stdout);
    process.exit(res.code);
  }
  res = await runExec('git', ['commit', '-m', 'Initial commit'], { cwd: targetDir });
  if (res.code !== 0) {
    console.error('git commit failed:', res.stderr || res.stdout);
    process.exit(res.code);
  }

  console.log(`Target setup complete at ${targetDir}`);
}

setupTarget().catch((err) => {
  console.error('Setup failed:', err);
  process.exit(1);
});
