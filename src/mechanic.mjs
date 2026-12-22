import runExec from './exec.mjs';
import config from './config.mjs';
import fs from 'node:fs';
import path from 'node:path';

export async function runMechanic({ targetDir, decision, exec = runExec, cfg = config }) {
  if (!decision || !decision.package || !decision.version) {
    return { ok: false, branch: null, error: 'No valid decision provided to mechanic' };
  }

  const sanitizedPkg = decision.package.replace(/[/@]/g, '-');
  const branch = `night-watch/${sanitizedPkg}-${decision.version}`;

  // 1. Reset and cleanup target repo state idempotently
  await exec('git', ['reset', '--hard'], { cwd: targetDir });
  await exec('git', ['clean', '-fd'], { cwd: targetDir });

  // Ensure main exists and checkout main
  const coMain = await exec('git', ['checkout', 'main'], { cwd: targetDir });
  if (coMain.code !== 0) {
    const coMaster = await exec('git', ['checkout', 'master'], { cwd: targetDir });
    if (coMaster.code !== 0) {
      return { ok: false, branch: null, error: `Failed to checkout main/master: ${coMaster.stderr}` };
    }
  }

  const hasLock = fs.existsSync(path.join(targetDir, 'package-lock.json'));
  const installArgs = hasLock ? ['ci'] : ['install'];
  const ciRes = await exec('npm', installArgs, { cwd: targetDir });
  if (ciRes.code !== 0) {
    return { ok: false, branch: null, error: `npm ${hasLock ? 'ci' : 'install'} failed after reset: ${ciRes.stderr}` };
  }

  // Create or checkout branch
  const branchRes = await exec('git', ['checkout', '-B', branch], { cwd: targetDir });
  if (branchRes.code !== 0) {
    return { ok: false, branch, error: `Failed to create/checkout branch ${branch}: ${branchRes.stderr}` };
  }

  // 2. Run Tirion headless
  const prompt = `Update package ${decision.package} to version ${decision.version} with npm, fix code that breaks, run npm test, do not commit.`;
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
      tirionSummary: tirionRes.stdout
    };
  }

  if (tirionRes.code !== 0) {
    return {
      ok: false,
      branch,
      error: tirionRes.stderr || `Tirion exited with code ${tirionRes.code}`,
      tirionSummary: tirionRes.stdout
    };
  }

  return {
    ok: true,
    branch,
    error: null,
    tirionSummary: tirionRes.stdout
  };
}

export default runMechanic;
