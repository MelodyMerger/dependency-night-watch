import path from 'node:path';
import fs from 'node:fs';
import runExec from './exec.mjs';
import config from './config.mjs';
import { readJson } from './store.mjs';

function isAllowedFile(file) {
  const normalized = file.replace(/\\/g, '/');
  if (normalized === 'package.json' || normalized === 'package-lock.json') return true;
  if (normalized.startsWith('src/')) return true;
  if (normalized.startsWith('test/')) return true;
  return false;
}

export async function inspect({ targetDir, decision, mechanic, exec = runExec, cfg = config, fetchImpl = global.fetch }) {
  if (!decision || !decision.package || !decision.version) {
    return { outcome: 'needs_human', reason: 'Invalid or missing decision', commit: null, sonar: null };
  }

  if (!mechanic || mechanic.ok === false) {
    await cleanupFailure(targetDir, exec, mechanic?.branch);
    return { outcome: 'needs_human', reason: mechanic?.error || 'Mechanic failed', commit: null, sonar: null };
  }

  // 1. Check if installed version via npm list equals decision.version exactly
  const npmListRes = await exec('npm', ['list', decision.package, '--json', '--depth=0'], { cwd: targetDir });
  let installedVersionMatch = false;
  try {
    const listData = JSON.parse(npmListRes.stdout);
    const resolvedVer = listData.dependencies?.[decision.package]?.version;
    if (resolvedVer === decision.version) {
      installedVersionMatch = true;
    }
  } catch (err) {
    installedVersionMatch = false;
  }

  if (!installedVersionMatch) {
    await cleanupFailure(targetDir, exec, mechanic?.branch);
    return { outcome: 'needs_human', reason: `Package ${decision.package} installed version did not update to ${decision.version} exactly`, commit: null, sonar: null };
  }

  // 2. Run npm test
  const testRes = await exec('npm', ['test'], { cwd: targetDir });
  if (testRes.code !== 0) {
    await cleanupFailure(targetDir, exec, mechanic?.branch);
    const testOutput = testRes.stderr || testRes.stdout || '';
    const truncatedTestErr = testOutput.length > 600 ? testOutput.slice(-600) : testOutput;
    return { outcome: 'needs_human', reason: `Tests failed after update: ${truncatedTestErr}`, commit: null, sonar: null };
  }

  // 3. Check allowed changed files
  const statusRes = await exec('git', ['status', '--porcelain'], { cwd: targetDir });
  const diffRes = await exec('git', ['diff', '--name-only', 'HEAD'], { cwd: targetDir });
  const untrackedRes = await exec('git', ['ls-files', '--others', '--exclude-standard'], { cwd: targetDir });

  const changedFiles = [
    ...(statusRes.stdout || '').split('\n').map(l => l.slice(2).trim()).filter(Boolean),
    ...(diffRes.stdout || '').split('\n').map(l => l.trim()).filter(Boolean),
    ...(untrackedRes.stdout || '').split('\n').map(l => l.trim()).filter(Boolean)
  ];

  const uniqueFiles = [...new Set(changedFiles)];
  const unauthorized = uniqueFiles.filter(f => !isAllowedFile(f));

  if (unauthorized.length > 0) {
    await cleanupFailure(targetDir, exec, mechanic?.branch);
    return { outcome: 'needs_human', reason: `Unauthorized files changed: ${unauthorized.join(', ')}`, commit: null, sonar: null };
  }

  // Check if changes touch test/ without Tirion having been used
  const touchesTest = uniqueFiles.some(f => f.replace(/\\/g, '/').startsWith('test/'));
  if (touchesTest && !mechanic?.tirionUsed) {
    await cleanupFailure(targetDir, exec, mechanic?.branch);
    return { outcome: 'needs_human', reason: 'Changes to test/ require Tirion usage', commit: null, sonar: null };
  }

  // Check package version in package.json matches decision.version
  try {
    const pkgJsonPath = path.join(targetDir, 'package.json');
    if (fs.existsSync(pkgJsonPath)) {
      const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
      const verInDeps = pkgJson.dependencies?.[decision.package] || pkgJson.devDependencies?.[decision.package];
      if (verInDeps) {
        const cleanVerInDeps = verInDeps.replace(/^[~^]/, '');
        const cleanDecisionVer = decision.version.replace(/^[~^]/, '');
        if (cleanVerInDeps !== cleanDecisionVer) {
          await cleanupFailure(targetDir, exec, mechanic?.branch);
          return { outcome: 'needs_human', reason: `Package version in package.json (${verInDeps}) does not match decision version (${decision.version})`, commit: null, sonar: null };
        }
      }
    }
  } catch (err) {
    // ignore
  }

  // 4. Commit and merge into main
  const addRes = await exec('git', ['add', '-A'], { cwd: targetDir });
  if (addRes.code !== 0) {
    await cleanupFailure(targetDir, exec, mechanic?.branch);
    return { outcome: 'needs_human', reason: 'Failed to git add changes', commit: null, sonar: null };
  }

  const commitMsg = `Update ${decision.package} to ${decision.version}`;
  const commitRes = await exec('git', [
    '-c', 'user.name=Night Watch',
    '-c', 'user.email=night-watch@localhost',
    'commit',
    '-m', commitMsg
  ], { cwd: targetDir });

  if (commitRes.code !== 0) {
    await cleanupFailure(targetDir, exec, mechanic?.branch);
    return { outcome: 'needs_human', reason: `Failed to git commit: ${commitRes.stderr}`, commit: null, sonar: null };
  }

  const revRes = await exec('git', ['rev-parse', 'HEAD'], { cwd: targetDir });
  const commitSha = revRes.stdout.trim();

  // Merge into main
  const coMain = await exec('git', ['checkout', 'main'], { cwd: targetDir });
  if (coMain.code !== 0) {
    await cleanupFailure(targetDir, exec, mechanic?.branch);
    return { outcome: 'needs_human', reason: `Failed to checkout main for merge: ${coMain.stderr}`, commit: commitSha, sonar: null };
  }

  const branchName = mechanic?.branch || `night-watch/${decision.package}-${decision.version}`;
  const mergeRes = await exec('git', [
    '-c', 'user.name=Night Watch',
    '-c', 'user.email=night-watch@localhost',
    'merge',
    '--no-ff',
    branchName
  ], { cwd: targetDir });
  if (mergeRes.code !== 0) {
    await cleanupFailure(targetDir, exec, branchName);
    return { outcome: 'needs_human', reason: `Failed to merge branch into main: ${mergeRes.stderr}`, commit: commitSha, sonar: null };
  }

  // 5. SonarQube check if configured
  let sonar = 'not configured';
  if (cfg.SONAR_TOKEN && cfg.SONAR_PROJECT_KEY) {
    try {
      const sonarUrl = `https://sonarcloud.io/api/qualitygates/project_status?projectKey=${cfg.SONAR_PROJECT_KEY}`;
      const fetchFn = fetchImpl || global.fetch;
      if (fetchFn) {
        const sonarRes = await fetchFn(sonarUrl, {
          headers: {
            'Authorization': `Bearer ${cfg.SONAR_TOKEN}`
          }
        });
        if (sonarRes.ok) {
          const sonarJson = await sonarRes.json();
          sonar = sonarJson.projectStatus?.status || 'UNKNOWN';
        } else {
          sonar = `error: HTTP ${sonarRes.status}`;
        }
      }
    } catch (err) {
      sonar = `error: ${err.message}`;
    }
  }

  return {
    outcome: 'updated',
    reason: 'Successfully updated package, verified tests, committed, and merged',
    commit: commitSha,
    sonar
  };
}

async function cleanupFailure(targetDir, exec, branch) {
  const resetRes = await exec('git', ['reset', '--hard'], { cwd: targetDir });
  if (resetRes.code !== 0) {
    console.error(`Error: git reset failed: ${resetRes.stderr}`);
  }
  const cleanRes = await exec('git', ['clean', '-fd'], { cwd: targetDir });
  if (cleanRes.code !== 0) {
    console.error(`Error: git clean failed: ${cleanRes.stderr}`);
  }
  const coMain = await exec('git', ['checkout', 'main'], { cwd: targetDir });
  if (coMain.code !== 0) {
    console.error(`Error: git checkout main failed: ${coMain.stderr}`);
  }
  if (branch) {
    const branchRes = await exec('git', ['branch', '-D', branch], { cwd: targetDir });
    if (branchRes.code !== 0) {
      console.error(`Error: git branch -D failed: ${branchRes.stderr}`);
    }
  }
  const hasLock = fs.existsSync(path.join(targetDir, 'package-lock.json'));
  const installArgs = hasLock ? ['ci'] : ['install'];
  const ciRes = await exec('npm', installArgs, { cwd: targetDir });
  if (ciRes.code !== 0) {
    console.error(`Error: npm ${hasLock ? 'ci' : 'install'} failed during cleanup: ${ciRes.stderr}`);
  }
}

export default inspect;
