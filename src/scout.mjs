import runExec from './exec.mjs';

export function parseOutdated(json) {
  try {
    const data = typeof json === 'string' ? JSON.parse(json) : json;
    if (!data || typeof data !== 'object') return [];
    return Object.entries(data).map(([name, info]) => ({
      name,
      current: info.current || '',
      wanted: info.wanted || '',
      latest: info.latest || '',
      type: info.type || 'dependencies',
      severity: 'none'
    }));
  } catch (err) {
    return [];
  }
}

export function parseAudit(json) {
  try {
    const data = typeof json === 'string' ? JSON.parse(json) : json;
    const severityMap = {};
    if (!data) return severityMap;

    // npm audit v2 format: vulnerabilities.<name>.severity
    if (data.vulnerabilities && typeof data.vulnerabilities === 'object') {
      for (const [name, vuln] of Object.entries(data.vulnerabilities)) {
        if (vuln && vuln.severity) {
          severityMap[name] = vuln.severity;
        }
      }
    }

    // npm audit v1 format or advisories
    if (data.advisories && typeof data.advisories === 'object') {
      for (const adv of Object.values(data.advisories)) {
        if (adv && adv.module_name && adv.severity) {
          severityMap[adv.module_name] = adv.severity;
        }
      }
    }

    return severityMap;
  } catch (err) {
    return {};
  }
}

export async function scout({ targetDir, finished = [], exec = runExec }) {
  const outdatedRes = await exec('npm', ['outdated', '--json'], { cwd: targetDir });
  const auditRes = await exec('npm', ['audit', '--json'], { cwd: targetDir });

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
