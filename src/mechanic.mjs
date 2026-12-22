import runExec from './exec.mjs';
import config from './config.mjs';
import fs from 'node:fs';
import path from 'node:path';

function isMajorBump(current, version) {
  if (!current || !version) return true;
  const currClean = current.replace(/^[^0-9]*/, '');
  const verClean = version.replace(/^[^0-9]*/, '');
  const majorCurr = parseInt(currClean.split('.')[0], 10);
  const majorVer = parseInt(verClean.split('.')[0], 10);
  return !isNaN(majorCurr) && !isNaN(majorVer) && majorCurr !== majorVer;
}

export async function runMechanic({ targetDir, decision, scoutContent = [], exec = runExec, cfg = config }) {
  if (!decision || !decision.package || !decision.version) {
    return { ok: false, branch: null, error: 'No valid decision provided to mechanic', tirionUsed: false };
  }

  const sanitizedPkg = decision.package.replace(/[/@]/g, '-');
  const branch = `night-watch/${sanitizedPkg}-${decision.version}`;

  // 1. Reset and cleanup target repo state idempotently
  const resetRes = await exec('git', ['reset', '--hard'], { cwd: targetDir });
  if (resetRes.code !== 0) {
    return { ok: false, branch: null, error: `Failed to git reset: ${resetRes.stderr}`, tirionUsed: false };
  }
  const cleanRes = await exec('git', ['clean', '-fd'], { cwd: targetDir });
  if (cleanRes.code !== 0) {
    return { ok: false, branch: null, error: `Failed to git clean: ${cleanRes.stderr}`, tirionUsed: false };
  }

  // Ensure main exists and checkout main
  const coMain = await exec('git', ['checkout', 'main'], { cwd: targetDir });
  if (coMain.code !== 0) {
    return { ok: false, branch: null, error: `Failed to checkout main: ${coMain.stderr}`, tirionUsed: false };
  }

  const hasLock = fs.existsSync(path.join(targetDir, 'package-lock.json'));
  const installArgs = hasLock ? ['ci'] : ['install'];
  const ciRes = await exec('npm', installArgs, { cwd: targetDir });
  if (ciRes.code !== 0) {
    return { ok: false, branch: null, error: `npm ${hasLock ? 'ci' : 'install'} failed after reset: ${ciRes.stderr}`, tirionUsed: false };
  }

  // Create or checkout branch
  const branchRes = await exec('git', ['checkout', '-B', branch], { cwd: targetDir });
  if (branchRes.code !== 0) {
    return { ok: false, branch, error: `Failed to create/checkout branch ${branch}: ${branchRes.stderr}`, tirionUsed: false };
  }

  // Find scout entry for current and type
  const scoutPkg = scoutContent.find(p => p.name === decision.package) || {};
  const current = scoutPkg.current || decision.current;
  const type = scoutPkg.type || decision.type || 'dependencies';

  // Run npm install <pkg>@<version> --save-exact [--save-dev]
  const installPkgArgs = ['install', `${decision.package}@${decision.version}`, '--save-exact', ...(type === 'devDependencies' ? ['--save-dev'] : [])];
  const pkgInstallRes = await exec('npm', installPkgArgs, { cwd: targetDir });
  if (pkgInstallRes.code !== 0) {
    return {
      ok: false,
      branch,
      error: `npm install package failed: ${pkgInstallRes.stderr || pkgInstallRes.stdout}`,
      tirionUsed: false
    };
  }

  // Run npm test
  const testRes = await exec('npm', ['test'], { cwd: targetDir });
  const testsPassed = testRes.code === 0;
  const major = isMajorBump(current, decision.version);

  if (testsPassed && !major) {
    return {
      ok: true,
      branch,
      error: null,
      tirionUsed: false,
      tirionSummary: null
    };
  }

  // Otherwise, hand over to Tirion
  const testOutput = [testRes.stdout, testRes.stderr].filter(Boolean).join('\n') || '';
  const last1500 = testOutput.length > 1500 ? testOutput.slice(-1500) : testOutput;
  const prompt = `The package ${decision.package} was updated from ${current || 'unknown'} to ${decision.version} and is already installed. Do not install anything and do not change versions. Test output: ${last1500}. Check that the code in src and test still uses the package correctly, fix what broke, never weaken or delete a test, run npm test, do not commit.`;
  
  const tirionBin = cfg.TIRION_BIN || 'tirion';
  const tirionModel = cfg.TIRION_MODEL || 'gemini-3.5-flash';

  const tirionArgs = [
    '-C',
    targetDir,
    '--build-provider-profile',
    'google',
    '--build-base-model',
    tirionModel,
    '--mode',
    'build',
    '--access',
    'auto',
    '--no-memory-auto-save',
    '--prompt',
    prompt
  ];

  const timeoutMs = 12 * 60 * 1000; // 12 minutes
  const tirionRes = await exec(tirionBin, tirionArgs, { timeoutMs });

  if (tirionRes.timedOut) {
    return {
      ok: false,
      branch,
      error: 'Tirion execution timed out (12 minutes)',
      tirionUsed: true,
      tirionSummary: tirionRes.stdout
    };
  }

  if (tirionRes.code !== 0) {
    const stderr = tirionRes.stderr || `Tirion exited with code ${tirionRes.code}`;
    const truncatedErr = stderr.length > 600 ? stderr.slice(-600) : stderr;
    return {
      ok: false,
      branch,
      error: truncatedErr,
      tirionUsed: true,
      tirionSummary: tirionRes.stdout
    };
  }

  return {
    ok: true,
    branch,
    error: null,
    tirionUsed: true,
    tirionSummary: tirionRes.stdout
  };
}

export default runMechanic;
