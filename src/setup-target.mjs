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

  async function run(cmd, args) {
    const res = await runExec(cmd, args, { cwd: targetDir });
    if (res.code !== 0) {
      throw new Error(res.stderr || res.stdout || `${cmd} failed with code ${res.code}`);
    }
  }

  console.log('Initializing git repository...');
  await run('git', ['init']);
  await run('git', ['branch', '-M', 'main']);

  await run('git', ['config', 'user.name', 'Night Watch Agent']);
  await run('git', ['config', 'user.email', 'night-watch@local']);

  console.log('Running npm install in target...');
  await run('npm', ['install']);

  console.log('Making initial commit...');
  await run('git', ['add', '.']);
  await run('git', ['commit', '-m', 'Initial commit']);

  console.log(`Target setup complete at ${targetDir}`);
}

setupTarget().catch((err) => {
  console.error('Setup failed:', err.message || err);
  process.exitCode = 1;
});
