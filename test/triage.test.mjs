import test from 'node:test';
import assert from 'node:assert';
import { extractJson, pickFallback, resolveDecision } from '../src/triage.mjs';

test('extractJson extracts json from markdown fences', () => {
  const text = 'Here is the decision:\n```json\n{"package": "lodash", "version": "4.17.21", "risk": "low", "reason": "ok"}\n```';
  const parsed = extractJson(text);
  assert.strictEqual(parsed.package, 'lodash');
  assert.strictEqual(parsed.version, '4.17.21');
});

test('pickFallback selects highest priority package (security and patch)', () => {
  const packages = [
    { name: 'minimist', current: '1.2.0', wanted: '1.2.5', latest: '1.2.5', severity: 'low' },
    { name: 'lodash', current: '4.17.15', wanted: '4.17.21', latest: '4.17.21', severity: 'high' }
  ];
  const decision = pickFallback(packages);
  assert.strictEqual(decision.package, 'lodash');
  assert.strictEqual(decision.version, '4.17.21');
  assert.strictEqual(decision.usedFallback, true);
});

test('resolveDecision validates LLM decision against scout packages', () => {
  const packages = [
    { name: 'lodash', current: '4.17.15', wanted: '4.17.21', latest: '4.17.21', severity: 'high' }
  ];
  const validText = '{"package": "lodash", "version": "4.17.21", "risk": "high", "reason": "test"}';
  const decision = resolveDecision(validText, packages);
  assert.strictEqual(decision.package, 'lodash');
  assert.strictEqual(decision.usedFallback, false);

  const invalidText = '{"package": "unknown", "version": "1.0.0"}';
  const fallbackDecision = resolveDecision(invalidText, packages);
  assert.strictEqual(fallbackDecision.package, 'lodash');
  assert.strictEqual(fallbackDecision.usedFallback, true);
});
