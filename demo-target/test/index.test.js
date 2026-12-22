const test = require('node:test');
const assert = require('node:assert');
const { runDemo } = require('../src/index.js');

test('demo target exercises all packages successfully', () => {
  const result = runDemo();
  assert.deepStrictEqual(result.chunked, [[1, 2], [3, 4]]);
  assert.strictEqual(result.args.foo, 'bar');
  assert.strictEqual(result.validSemver, '7.3.2');
  assert.strictEqual(result.formattedDate, '2020-01-01');
  assert.strictEqual(result.duration, 86400000);
  assert.match(result.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.ok(typeof result.colored === 'string');
  assert.strictEqual(result.parsedYargs.port, 8080);
  assert.strictEqual(typeof result.nano, 'string');
  assert.strictEqual(result.version, '6.0.0');
});
