import path from 'node:path';
import fs from 'node:fs';
import runExec from './exec.mjs';
import config from './config.mjs';

function isAllowedFile(file) {
  const normalized = file.replace(/\\/g, '/');
  if (normalized === 'package.json' || normalized === 'package-lock.json') return true;
  if (normalized.startsWith('src/')) return true;
  if (normalized.startsWith('test/')) return true;
  return false;
}

export async function readSonarStatus(cfg, fetchImpl = global.fetch) {
  if (!cfg.SONAR_TOKEN || !cfg.SONAR_PROJECT_KEY) {
    return 'not configured';
  }
  try {
    const sonarUrl = `https://sonarcloud.io/api/qualitygates/project_status?projectKey=${cfg.SONAR_PROJECT_KEY}`;
    const fetchFn = fetchImpl || global.fetch;
    if (!fetchFn) return 'not configured';
    const sonarRes = await fetchFn(sonarUrl, {
      headers: { 'Authorization': `Bearer ${cfg.SONAR_TOKEN}` }
    });
    if (sonarRes.ok) {
      const sonarJson = await sonarRes.json();
      return sonarJson.projectStatus?.status || 'UNKNOWN';
    }
    return `error: HTTP ${sonarRes.status}`;
  } catch (err) {
    return `error: ${err.message}`;
  }
}

export async function mergeIntoMain(targetDir, branchName, exec) {
  const coMain = await exec('git', ['checkout', 'main'], { cwd: targetDir });
  if (coMain.code !== 0) {
    return { ok: false, error: `Failed to checkout main for merge: ${coMain.stderr}` };
  }
  const mergeRes = await exec('git', [
    '-c', 'user.name=Night Watch',
    '-c', 'user.email=night-watch@localhost',
    'merge',
    '--no-ff',
    branchName
  ], { cwd: targetDir });
  if (mergeRes.code !== 0) {
    return { ok: false, error: `Failed to merge branch into main: ${mergeRes.stderr}` };
  }
  return { ok: true };
}

export function checkDependencies(pkgJson, mainPkg, decision) {
  for (const type of ['dependencies', 'devDependencies']) {
    const mainDeps = mainPkg[type] || {};
    const currDeps = pkgJson[type] || {};

    for (const [name, ver] of Object.entries(currDeps)) {
      if (name === decision.package) continue;
      const additionLabel = type === 'dependencies' ? 'dependency' : 'devDependency';
      if (!mainDeps.hasOwnProperty(name)) return `Unauthorized ${additionLabel} added: ${name}`;
      const versionLabel = type === 'dependencies' ? 'Dependency' : 'devDependency';
      if (mainDeps[name] !== ver) return `${versionLabel} version changed for ${name}: ${ver} vs main ${mainDeps[name]}`;
    }

    for (const [name] of Object.entries(mainDeps)) {
      if (name === decision.package) continue;
      const removedLabel = type === 'dependencies' ? 'Dependency' : 'devDependency';
      if (!currDeps.hasOwnProperty(name)) return `${removedLabel} removed: ${name}`;
    }
  }
  return null;
}

export async function needsHuman(targetDir, exec, branch, reason, extra = {}) {
  await cleanupFailure(targetDir, exec, branch);
  return { outcome: 'needs_human', reason, commit: null, sonar: null, ...extra };
}

export async function commitChange(targetDir, exec, message) {
  const addRes = await exec('git', ['add', '-A'], { cwd: targetDir });
  if (addRes.code !== 0) return { ok: false, error: 'Failed to git add changes' };

  const commitRes = await exec('git', [
    '-c', 'user.name=Night Watch',
    '-c', 'user.email=night-watch@localhost',
    'commit',
    '-m', message
  ], { cwd: targetDir });

  if (commitRes.code !== 0) return { ok: false, error: `Failed to git commit: ${commitRes.stderr}` };

  const revRes = await exec('git', ['rev-parse', 'HEAD'], { cwd: targetDir });
  return { ok: true, commitSha: revRes.stdout.trim() };
}

function updateMessage(decision) {
  return `Update ${decision.package} to ${decision.version}`;
}

// Saves the change on its own branch, so a person can look at it, and leaves main as it was.
async function keepForReview(targetDir, exec, decision, { reason, branch }) {
  const statusRes = await exec('git', ['status', '--porcelain'], { cwd: targetDir });
  if (statusRes.stdout.trim() !== '') {
    const message = `Needs review: update ${decision.package} to ${decision.version}`;
    const commitRes = await commitChange(targetDir, exec, message);
    if (!commitRes.ok) {
      return await needsHuman(targetDir, exec, null, `${reason} (not saved: ${commitRes.error})`, { branch });
    }
  }
  const revRes = await exec('git', ['rev-parse', branch], { cwd: targetDir });
  return await needsHuman(targetDir, exec, null, reason, { branch, commit: revRes.stdout.trim() });
}

export async function versionInMain(targetDir, decision, exec) {
  try {
    const showRes = await exec('git', ['show', 'main:package.json'], { cwd: targetDir });
    if (showRes.code === 0) {
      const mainPkg = JSON.parse(showRes.stdout);
      const verInMain = mainPkg.dependencies?.[decision.package] || mainPkg.devDependencies?.[decision.package];
      if (verInMain) {
        const cleanVerInMain = verInMain.replace(/^[~^]/, '');
        const cleanDecisionVer = decision.version.replace(/^[~^]/, '');
        if (cleanVerInMain === cleanDecisionVer) {
          return { matches: true, mainPkg };
        }
      }
      return { matches: false, mainPkg };
    }
  } catch (err) {
    console.error(`Error reading main:package.json: ${err.message}`);
  }
  return { matches: false, mainPkg: null };
}

export async function verifyChange(targetDir, decision, mechanic, exec) {
  const npmListRes = await exec('npm', ['list', decision.package, '--json', '--depth=0'], { cwd: targetDir });
  let installedVersionMatch = false;
  try {
    const listData = JSON.parse(npmListRes.stdout);
    const resolvedVer = listData.dependencies?.[decision.package]?.version;
    if (resolvedVer === decision.version) {
      installedVersionMatch = true;
    }
  } catch (err) {
    console.error(`Error parsing npm list JSON: ${err.message}`);
    installedVersionMatch = false;
  }

  if (!installedVersionMatch) {
    return { ok: false, reason: `Package ${decision.package} installed version did not update to ${decision.version} exactly` };
  }

  const testRes = await exec('npm', ['test'], { cwd: targetDir });
  if (testRes.code !== 0) {
    const testOutput = [testRes.stdout, testRes.stderr].filter(Boolean).join('\n') || '';
    const truncatedTestErr = testOutput.length > 600 ? testOutput.slice(-600) : testOutput;
    return { ok: false, reason: `Tests failed after update: ${truncatedTestErr}` };
  }

  const diffRes = await exec('git', ['diff', '--name-only', 'main'], { cwd: targetDir });
  const untrackedRes = await exec('git', ['ls-files', '--others', '--exclude-standard'], { cwd: targetDir });

  const changedFiles = [
    ...(diffRes.stdout || '').split('\n').map(l => l.trim()).filter(Boolean),
    ...(untrackedRes.stdout || '').split('\n').map(l => l.trim()).filter(Boolean)
  ];

  const uniqueFiles = [...new Set(changedFiles)];
  const unauthorized = uniqueFiles.filter(f => !isAllowedFile(f));

  if (unauthorized.length > 0) {
    return { ok: false, reason: `Unauthorized files changed: ${unauthorized.join(', ')}`, keepBranch: false };
  }

  const testFiles = uniqueFiles.filter(f => f.replace(/\\/g, '/').startsWith('test/'));
  if (testFiles.length > 0) {
    const branchName = mechanic?.branch || `night-watch/${decision.package}-${decision.version}`;
    return {
      ok: false,
      reason: `the change edits tests, a person must check it: ${testFiles.join(', ')}`,
      keepBranch: true,
      branch: branchName
    };
  }

  return { ok: true };
}

export async function inspect({ targetDir, decision, mechanic, exec = runExec, cfg = config, fetchImpl = global.fetch }) {
  if (!decision || !decision.package || !decision.version) {
    return { outcome: 'needs_human', reason: 'Invalid or missing decision', commit: null, sonar: null };
  }

  if (!mechanic || mechanic.ok === false) {
    return await needsHuman(targetDir, exec, mechanic?.branch, mechanic?.error || 'Mechanic failed');
  }

  const verifyRes = await verifyChange(targetDir, decision, mechanic, exec);
  if (!verifyRes.ok) {
    if (verifyRes.keepBranch) {
      return await keepForReview(targetDir, exec, decision, verifyRes);
    }
    return await needsHuman(targetDir, exec, mechanic?.branch, verifyRes.reason);
  }

  const mainMatchesResult = await versionInMain(targetDir, decision, exec);
  if (mainMatchesResult.matches) {
    await exec('git', ['checkout', 'main'], { cwd: targetDir });
    let commitSha = null;
    try {
      const logRes = await exec('git', ['log', '-n', '1', '--format=%H', '--grep', updateMessage(decision), '--fixed-strings'], { cwd: targetDir });
      if (logRes.code === 0 && logRes.stdout.trim()) {
        commitSha = logRes.stdout.trim();
      }
    } catch (err) {
      console.error(`Error finding update commit: ${err.message}`);
    }
    if (!commitSha) {
      const revRes = await exec('git', ['rev-parse', 'main'], { cwd: targetDir });
      commitSha = revRes.stdout.trim();
    }
    const sonar = await readSonarStatus(cfg, fetchImpl);
    return {
      outcome: 'updated',
      reason: 'Successfully updated package (already merged)',
      commit: commitSha,
      sonar
    };
  }

  const pkgJsonPath = path.join(targetDir, 'package.json');
  let pkgJson;
  try {
    const pkgContent = fs.readFileSync(pkgJsonPath, 'utf8');
    pkgJson = JSON.parse(pkgContent);
  } catch (err) {
    return await needsHuman(targetDir, exec, mechanic?.branch, `Failed to read or parse package.json: ${err.message}`);
  }

  const verInDeps = pkgJson.dependencies?.[decision.package] || pkgJson.devDependencies?.[decision.package];
  if (!verInDeps) {
    return await needsHuman(targetDir, exec, mechanic?.branch, `Package ${decision.package} not found in package.json dependencies`);
  }
  const cleanVerInDeps = verInDeps.replace(/^[~^]/, '');
  const cleanDecisionVer = decision.version.replace(/^[~^]/, '');
  if (cleanVerInDeps !== cleanDecisionVer) {
    return await needsHuman(targetDir, exec, mechanic?.branch, `Package version in package.json (${verInDeps}) does not match decision version (${decision.version})`);
  }

  let mainPkg = mainMatchesResult.mainPkg;
  if (!mainPkg) {
    const showRes = await exec('git', ['show', 'main:package.json'], { cwd: targetDir });
    if (showRes.code !== 0) {
      return await needsHuman(targetDir, exec, mechanic?.branch, `Failed to read main:package.json: ${showRes.stderr}`);
    }
    try {
      mainPkg = JSON.parse(showRes.stdout);
    } catch (err) {
      return await needsHuman(targetDir, exec, mechanic?.branch, `Failed to parse main:package.json: ${err.message}`);
    }
  }

  const depError = checkDependencies(pkgJson, mainPkg, decision);
  if (depError) {
    return await needsHuman(targetDir, exec, mechanic?.branch, depError);
  }

  const treeStatusRes = await exec('git', ['status', '--porcelain'], { cwd: targetDir });
  const isTreeClean = (treeStatusRes.stdout || '').trim() === '';
  const branchName = mechanic?.branch || `night-watch/${decision.package}-${decision.version}`;

  if (!isTreeClean) {
    const commitRes = await commitChange(targetDir, exec, updateMessage(decision));
    if (!commitRes.ok) {
      return await needsHuman(targetDir, exec, mechanic?.branch, commitRes.error);
    }
    
    // Branch was just committed on, now merge
    const mergeResult = await mergeIntoMain(targetDir, branchName, exec);
    if (!mergeResult.ok) {
      return await needsHuman(targetDir, exec, branchName, mergeResult.error);
    }
    
    const sonar = await readSonarStatus(cfg, fetchImpl);
    return {
      outcome: 'updated',
      reason: 'Successfully updated package, verified, committed, and merged',
      commit: commitRes.commitSha,
      sonar
    };
  }

  // If tree is clean, it might already be committed.
  // Check if head is ahead of main
  const headRevRes = await exec('git', ['rev-parse', 'HEAD'], { cwd: targetDir });
  const mainRevRes = await exec('git', ['rev-parse', 'main'], { cwd: targetDir });
  const headSha = headRevRes.stdout.trim();
  const mainSha = mainRevRes.stdout.trim();

  if (headSha !== mainSha) {
    // Already committed on a branch
    const mergeResult = await mergeIntoMain(targetDir, branchName, exec);
    if (!mergeResult.ok) {
      return await needsHuman(targetDir, exec, branchName, mergeResult.error);
    }
    const sonar = await readSonarStatus(cfg, fetchImpl);
    return {
      outcome: 'updated',
      reason: 'Successfully updated package, verified, already committed, and merged',
      commit: headSha,
      sonar
    };
  }
  
  return await needsHuman(targetDir, exec, mechanic?.branch, 'Tree is clean but not committed or ahead of main');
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
