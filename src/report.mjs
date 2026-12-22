import fs from 'node:fs';
import path from 'node:path';
import { readLedger, readJson, dataPath } from './store.mjs';

const NIGHT_STATE_PATH = dataPath('state', 'night.json');

export function renderReport({ ledger, events = [] } = {}) {
  const pkgs = ledger?.packages || [];
  const updated = pkgs.filter(p => p.outcome === 'updated');
  const failedOrNeeds = pkgs.filter(p => p.outcome === 'failed' || p.outcome === 'needs_human');

  const crashesAndResumes = events.filter(e => 
    e.kind === 'workflow.checkpointed' || 
    e.kind === 'workflow.resume' ||
    e.kind === 'cycle.error' ||
    e.kind === 'process.restart' ||
    (e.message && (e.message.includes('resume') || e.message.includes('crash') || e.message.includes('error') || e.message.includes('restart')))
  );

  const nightState = readJson(NIGHT_STATE_PATH, {});
  const times = pkgs.map(p => p.timestamp).filter(Boolean);
  let startTime = new Date().toISOString();
  if (nightState.startTime) {
    startTime = new Date(nightState.startTime).toISOString();
  } else if (times.length > 0) {
    startTime = times[0];
  }
  const endTime = new Date().toISOString();

  let md = `# Good morning - Dependency Night Watch Report\n\n`;
  md += `Generated at: ${endTime}\n\n`;

  md += `## Updated Packages (${updated.length})\n`;
  if (updated.length === 0) {
    md += `*None*\n\n`;
  } else {
    for (const u of updated) {
      const tirionStr = u.tirionUsed ? 'Yes' : 'No';
      md += `- **${u.package}** -> v${u.version} (Commit: \`${u.commit || 'N/A'}\`, Tirion used: ${tirionStr})\n  - Reason: ${u.reason}\n  - Time: ${u.timestamp}\n`;
      if (u.tirionUsed) {
        const tirionDesc = (u.tirionChanged && u.tirionChanged.length > 0)
          ? `Tirion changed: ${u.tirionChanged.join(', ')}`
          : `Tirion checked it, no change needed`;
        md += `  - ${tirionDesc}\n`;
      }
      if (u.note) {
        md += `  - Note: ${u.note}\n`;
      }
    }
    md += `\n`;
  }

  md += `## Failed or Needs You (${failedOrNeeds.length})\n`;
  if (failedOrNeeds.length === 0) {
    md += `*None*\n\n`;
  } else {
    for (const f of failedOrNeeds) {
      const tirionStr = f.tirionUsed ? 'Yes' : 'No';
      md += `- **${f.package}** (Outcome: ${f.outcome}, Tirion used: ${tirionStr})\n  - Reason: ${f.reason}\n  - Time: ${f.timestamp}\n`;
      if (f.branch) {
        md += `  - Branch: \`${f.branch}\`\n`;
      }
      if (f.tirionUsed) {
        const tirionDesc = (f.tirionChanged && f.tirionChanged.length > 0)
          ? `Tirion changed: ${f.tirionChanged.join(', ')}`
          : `Tirion checked it, no change needed`;
        md += `  - ${tirionDesc}\n`;
      }
      if (f.note) {
        md += `  - Note: ${f.note}\n`;
      }
    }
    md += `\n`;
  }

  md += `## Crashes and Resumes\n`;
  if (crashesAndResumes.length === 0) {
    md += `*No crashes or resumptions recorded.*\n\n`;
  } else {
    for (const c of crashesAndResumes) {
      const msg = String(c.message || JSON.stringify(c)).replace(/\r?\n/g, ' ');
      const line = `- [${c.timestamp || new Date().toISOString()}] ${c.kind || 'event'}: ${msg}`.slice(0, 200);
      md += `${line}\n`;
    }
    md += `\n`;
  }

  md += `## Times\n`;
  md += `- Start: ${startTime}\n`;
  md += `- End: ${endTime}\n`;

  return md;
}

const DEFAULT_REPORT_PATH = dataPath('runs', 'morning-report.md');

export function writeReport(ledger = readLedger(), events = readJson(dataPath('state', 'events.json'), []), reportPath = DEFAULT_REPORT_PATH) {
  const md = renderReport({ ledger, events });
  const dir = path.dirname(reportPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(reportPath, md, 'utf8');
  return reportPath;
}

export default { renderReport, writeReport };
