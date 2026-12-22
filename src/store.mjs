import fs from 'node:fs';
import path from 'node:path';

export function dataPath(...parts) {
  const base = process.env.WATCH_DATA_DIR || '.';
  return path.resolve(base, ...parts);
}

export function writeJson(filePath, data) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tempPath = `${filePath}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

export function readJson(filePath, defaultValue = null) {
  if (!fs.existsSync(filePath)) {
    return defaultValue;
  }
  const content = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(content);
}

const DEFAULT_LEDGER_PATH = dataPath('state', 'ledger.json');

export function readLedger(ledgerPath = DEFAULT_LEDGER_PATH) {
  const data = readJson(ledgerPath, { packages: [] });
  if (!data.packages) {
    data.packages = [];
  }
  return data;
}

export function writeLedger(ledgerData, ledgerPath = DEFAULT_LEDGER_PATH) {
  writeJson(ledgerPath, ledgerData);
}

export function appendLedgerEntry(entry, ledgerPath = DEFAULT_LEDGER_PATH) {
  const ledger = readLedger(ledgerPath);
  // Check if package already exists, update or push
  const index = ledger.packages.findIndex(p => p.package === entry.package);
  if (index >= 0) {
    ledger.packages[index] = { ...ledger.packages[index], ...entry };
  } else {
    ledger.packages.push(entry);
  }
  writeLedger(ledger, ledgerPath);
}

export function getFinishedPackages(ledgerPath = DEFAULT_LEDGER_PATH) {
  const ledger = readLedger(ledgerPath);
  return ledger.packages.filter(p => p.outcome === 'updated' || p.outcome === 'failed' || p.outcome === 'needs_human').map(p => p.package);
}
