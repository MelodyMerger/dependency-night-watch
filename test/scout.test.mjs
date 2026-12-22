import test from 'node:test';
import assert from 'node:assert';
import { parseOutdated, parseAudit, scout } from '../src/scout.mjs';

test('parseOutdated parses npm outdated json correctly', () => {
  const json = JSON.stringify({
    "lodash": {
      "current": "4.17.15",
      "wanted": "4.17.21",
      "latest": "4.17.21",
      "type": "dependencies"
    }
  });
  const parsed = parseOutdated(json);
  assert.strictEqual(parsed.length, 1);
  assert.strictEqual(parsed[0].name, 'lodash');
  assert.strictEqual(parsed[0].current, '4.17.15');
  assert.strictEqual(parsed[0].wanted, '4.17.21');
});

test('parseAudit parses npm audit json correctly', () => {
  const json = JSON.stringify({
    "vulnerabilities": {
      "lodash": {
        "severity": "high"
      }
    }
  });
  const auditMap = parseAudit(json);
  assert.strictEqual(auditMap['lodash'], 'high');
});

test('scout runs exec and filters finished packages', async () => {
  const fakeExec = async (cmd, args) => {
    if (args.includes('outdated')) {
      return {
        code: 1,
        stdout: JSON.stringify({
          "lodash": { "current": "4.17.15", "wanted": "4.17.21", "latest": "4.17.21" },
          "minimist": { "current": "1.2.0", "wanted": "1.2.5", "latest": "1.2.5" }
        }),
        stderr: ''
      };
    }
    if (args.includes('audit')) {
      return {
        code: 0,
        stdout: JSON.stringify({
          "vulnerabilities": {
            "lodash": { "severity": "high" }
          }
        }),
        stderr: ''
      };
    }
    return { code: 0, stdout: '', stderr: '' };
  };

  const results = await scout({ targetDir: '.', finished: ['minimist'], exec: fakeExec });
  assert.strictEqual(results.length, 1);
  assert.strictEqual(results[0].name, 'lodash');
  assert.strictEqual(results[0].severity, 'high');
  assert.strictEqual(results[0].wanted, '4.17.21');
});
