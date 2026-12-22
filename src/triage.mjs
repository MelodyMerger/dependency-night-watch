export const TRIAGE_INSTRUCTIONS = `You are an expert dependency manager agent.
Given a list of outdated npm packages with their current, wanted, latest versions and security severity, choose ONE package to update next.
Prefer security fixes (critical > high > moderate > low), then patch, minor, and major updates.
Output strict JSON with keys:
- "package": string name of the package to update, or null if none
- "version": string version to update to (must be the package's wanted or latest version)
- "risk": "low", "medium", or "high"
- "reason": short explanation of why this package was chosen
Example: {"package": "lodash", "version": "4.17.21", "risk": "high", "reason": "Fixes critical vulnerability and is a patch update."}`;

export function extractJson(text) {
  if (!text) return null;
  const match = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  const jsonStr = match ? match[1] : text;
  try {
    return JSON.parse(jsonStr.trim());
  } catch (err) {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch (e) {
        return null;
      }
    }
    return null;
  }
}

function getSeverityRank(severity) {
  const s = (severity || '').toLowerCase();
  if (s === 'critical') return 500;
  if (s === 'high') return 400;
  if (s === 'moderate') return 300;
  if (s === 'low') return 200;
  return 100;
}

function getUpdateTypeRank(current, target) {
  if (!current || !target) return 1;
  const partsCurr = current.split('.').map(Number);
  const partsTarget = target.split('.').map(Number);
  if (partsCurr[0] !== partsTarget[0]) return 1; // major
  if (partsCurr[1] !== partsTarget[1]) return 2; // minor
  return 3; // patch
}

export function pickFallback(packages) {
  if (!packages || packages.length === 0) {
    return {
      package: null,
      version: null,
      risk: null,
      reason: 'No packages available to update',
      usedFallback: true
    };
  }

  // Sort by severity (desc) then update type (patch > minor > major)
  const sorted = [...packages].sort((a, b) => {
    const rankA = getSeverityRank(a.severity);
    const rankB = getSeverityRank(b.severity);
    if (rankA !== rankB) return rankB - rankA;

    const targetA = a.wanted || a.latest;
    const targetB = b.wanted || b.latest;
    const typeRankA = getUpdateTypeRank(a.current, targetA);
    const typeRankB = getUpdateTypeRank(b.current, targetB);
    return typeRankB - typeRankA;
  });

  const best = sorted[0];
  let version = best.wanted || best.latest;
  if (version === best.current && best.latest) {
    version = best.latest;
  }
  const severity = (best.severity || '').toLowerCase();
  let risk = 'low';
  if (severity === 'critical' || severity === 'high') {
    risk = 'high';
  } else if (severity === 'moderate') {
    risk = 'medium';
  }

  return {
    package: best.name,
    version,
    risk,
    reason: `Fallback selection prioritizing security and patch updates (severity: ${best.severity})`,
    usedFallback: true
  };
}

export function resolveDecision(text, packages) {
  if (!packages || packages.length === 0) {
    return {
      package: null,
      version: null,
      risk: null,
      reason: 'No packages available',
      usedFallback: false
    };
  }

  const parsed = extractJson(text);
  if (!parsed || !parsed.package || !parsed.version) {
    return pickFallback(packages);
  }

  const matchPkg = packages.find(p => p.name === parsed.package);
  if (!matchPkg) {
    return pickFallback(packages);
  }

  const validVersion = (matchPkg.wanted === parsed.version || matchPkg.latest === parsed.version) && parsed.version !== matchPkg.current;
  if (!validVersion) {
    return pickFallback(packages);
  }

  return {
    package: matchPkg.name,
    version: parsed.version,
    risk: parsed.risk || 'low',
    reason: parsed.reason || 'LLM triage decision',
    usedFallback: false
  };
}

export default resolveDecision;
