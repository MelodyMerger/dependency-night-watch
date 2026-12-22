import runExec from './exec.mjs';

export function parseOutdated(jsonStr) {
  if (jsonStr === undefined || jsonStr === null || jsonStr.trim() === '') {
    return [];
  }
  let data;
  try {
    data = JSON.parse(jsonStr);
  } catch (err) {
    throw new Error(`Failed to parse npm outdated JSON: ${err.message}`);
  }
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid npm outdated output format');
  }
  if (data.error) {
    throw new Error(`npm outdated error: ${data.error.summary || JSON.stringify(data.error)}`);
  }
  return Object.entries(data)
    .filter(([name, info]) => info.latest && info.current && info.latest !== info.current)
    .map(([name, info]) => ({
    name,
    current: info.current || '',
    wanted: info.wanted || '',
    latest: info.latest || '',
    type: info.type || 'dependencies',
    severity: 'none'
  }));
}

export function parseAudit(jsonStr) {
  if (jsonStr === undefined || jsonStr === null || jsonStr.trim() === '') {
    return {};
  }
  let data;
  try {
    data = JSON.parse(jsonStr);
  } catch (err) {
    throw new Error(`Failed to parse npm audit JSON: ${err.message}`);
  }
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid npm audit output format');
  }
  if (data.error) {
    throw new Error(`npm audit error: ${data.error.summary || JSON.stringify(data.error)}`);
  }
  const severityMap = {};
  if (data.vulnerabilities && typeof data.vulnerabilities === 'object') {
    for (const [name, vuln] of Object.entries(data.vulnerabilities)) {
      if (vuln && vuln.severity) {
        severityMap[name] = vuln.severity;
      }
    }
  }
  return severityMap;
}

export async function scout({ targetDir, finished = [], exec = runExec }) {
  const outdatedRes = await exec('npm', ['outdated', '--json'], { cwd: targetDir });
  if (outdatedRes.code === 1 && (!outdatedRes.stdout || outdatedRes.stdout.trim() === '')) {
    throw new Error(outdatedRes.stderr || 'npm outdated failed');
  }
  const auditRes = await exec('npm', ['audit', '--json'], { cwd: targetDir });
  if (auditRes.code === 1 && (!auditRes.stdout || auditRes.stdout.trim() === '')) {
    throw new Error(auditRes.stderr || 'npm audit failed');
  }

  const packages = parseOutdated(outdatedRes.stdout || outdatedRes.stderr || '{}');
  const auditMap = parseAudit(auditRes.stdout || auditRes.stderr || '{}');

  const finishedSet = new Set(finished);

  return packages
    .map(pkg => ({
      ...pkg,
      severity: auditMap[pkg.name] || pkg.severity || 'none'
    }))
    .filter(pkg => !finishedSet.has(pkg.name));
}

export default scout;
