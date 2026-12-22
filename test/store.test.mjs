import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { writeJson, readJson, readLedger, appendLedgerEntry, getFinishedPackages } from '../src/store.mjs';

test('store writeJson and readJson work atomically', () => {
  const testFile = 'state/test-data.json';
  if (fs.existsSync(testFile)) {
    fs.unlinkSync(testFile);
  }

  const payload = { test: true, value: 42 };
  writeJson(testFile, payload);

  assert.ok(fs.existsSync(testFile), 'Test json file should exist');
  const readBack = readJson(testFile);
  assert.deepStrictEqual(readBack, payload);

  fs.unlinkSync(testFile);
});

test('store ledger helpers work correctly', () => {
  const testLedger = 'state/test-ledger.json';
  if (fs.existsSync(testLedger)) {
    fs.unlinkSync(testLedger);
  }

  const entry = {
    package: 'lodash',
    version: '4.17.21',
    outcome: 'updated',
    reason: 'security fix',
    timestamp: new Date().toISOString(),
    commit: 'abc1234'
  };

  appendLedgerEntry(entry, testLedger);

  const ledger = readLedger(testLedger);
  assert.strictEqual(ledger.packages.length, 1);
  assert.deepStrictEqual(ledger.packages[0], entry);

  const finished = getFinishedPackages(testLedger);
  assert.deepStrictEqual(finished, ['lodash']);

  fs.unlinkSync(testLedger);
});

test('appendLedgerEntry replaces existing entry by package name rather than adding a duplicate', () => {
  const testLedger = 'state/test-ledger-dup.json';
  if (fs.existsSync(testLedger)) {
    fs.unlinkSync(testLedger);
  }

  const entry1 = {
    package: 'lodash',
    version: '4.17.20',
    outcome: 'failed'
  };
  const entry2 = {
    package: 'lodash',
    version: '4.17.21',
    outcome: 'updated',
    commit: 'xyz5678'
  };

  appendLedgerEntry(entry1, testLedger);
  appendLedgerEntry(entry2, testLedger);

  const ledger = readLedger(testLedger);
  assert.strictEqual(ledger.packages.length, 1, 'Should have exactly 1 entry for lodash');
  assert.strictEqual(ledger.packages[0].version, '4.17.21');
  assert.strictEqual(ledger.packages[0].outcome, 'updated');
  assert.strictEqual(ledger.packages[0].commit, 'xyz5678');

  fs.unlinkSync(testLedger);
});
