import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { renderReport, writeReport } from '../src/report.mjs';
import { dataPath } from '../src/store.mjs';

test('renderReport renders markdown sections correctly', () => {
  const ledger = {
    packages: [
      { package: 'lodash', version: '4.17.21', outcome: 'updated', reason: 'security fix', timestamp: '2025-01-01T00:00:00.000Z', commit: 'abc1234' },
      { package: 'minimist', version: '1.2.6', outcome: 'needs_human', reason: 'tests failed', timestamp: '2025-01-01T01:00:00.000Z' }
    ]
  };
  const events = [
    { kind: 'workflow.checkpointed', timestamp: '2025-01-01T00:30:00.000Z', message: 'Checkpoint saved at superstep 2' }
  ];

  const md = renderReport({ ledger, events });

  assert.ok(md.includes('Good morning'), 'Should include Good morning header');
  assert.ok(md.includes('lodash'), 'Should include updated lodash');
  assert.ok(md.includes('minimist'), 'Should include minimist in needs_human/failed');
  assert.ok(md.toLowerCase().includes('crashes and resumes'), 'Should include Crashes and resumes section');
  assert.ok(md.includes('Times'), 'Should include Times section');
});

test('writeReport writes file to disk', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'night-watch-report-'));
  const origWatchDataDir = process.env.WATCH_DATA_DIR;
  process.env.WATCH_DATA_DIR = tmpDir;
  try {
    const testReportPath = dataPath('runs', 'test-morning-report.md');
    const ledger = { packages: [] };
    const writtenPath = writeReport(ledger, [], testReportPath);

    assert.strictEqual(writtenPath, testReportPath);
    assert.ok(fs.existsSync(testReportPath), 'Report file should exist');

    const content = fs.readFileSync(testReportPath, 'utf8');
    assert.ok(content.includes('Good morning'));
  } finally {
    process.env.WATCH_DATA_DIR = origWatchDataDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
