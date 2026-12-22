import test from 'node:test';
import assert from 'node:assert';
import { NEW_VERSION, createTargetRepo, inspectUpdate } from './fixtures/target-repo.mjs';

const branch = 'night-watch/lodash-4.17.21';
const EDITS_TESTS = 'the change edits tests, a person must check it';

async function inspectChange(change, options = {}) {
  const repo = await createTargetRepo();
  try {
    await repo.git('checkout', '-b', branch);
    change(repo);
    return await inspectUpdate(repo, { branch, ...options });
  } finally {
    repo.remove();
  }
}

test('inspect verifies changes, tests, commit and merge', async () => {
  const result = await inspectChange(repo => {
    repo.writePackageJson({ lodash: NEW_VERSION });
    repo.write('src/index.js', 'module.exports = { updated: true };\n');
  });

  assert.strictEqual(result.outcome, 'updated');
  assert.strictEqual(result.sonar, 'not configured');
});

for (const tirionUsed of [false, true]) {
  test(`inspect never merges a change that edits test/ (Tirion used: ${tirionUsed})`, async () => {
    const result = await inspectChange(repo => {
      repo.writePackageJson({ lodash: NEW_VERSION });
      repo.write('test/lodash.test.js', '// test change\n');
    }, { tirionUsed });

    assert.strictEqual(result.outcome, 'needs_human');
    assert.ok(result.reason.includes(EDITS_TESTS));
    assert.strictEqual(result.branch, branch);
    assert.match(result.commit, /^[0-9a-f]{40}$/);
  });
}

test('inspect rejects package.json with an added dependency', async () => {
  const result = await inspectChange(repo => repo.writePackageJson({ lodash: NEW_VERSION, express: '4.18.0' }));

  assert.strictEqual(result.outcome, 'needs_human');
  assert.ok(result.reason.includes('Unauthorized dependency added: express'));
});

test('inspect rejects unreadable or invalid package.json', async () => {
  const result = await inspectChange(repo => repo.write('package.json', 'INVALID JSON'));

  assert.strictEqual(result.outcome, 'needs_human');
  assert.ok(result.reason.includes('Failed to read or parse package.json'));
});
