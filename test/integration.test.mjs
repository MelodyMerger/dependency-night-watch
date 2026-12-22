import test from 'node:test';
import assert from 'node:assert';
import { NEW_VERSION, OLD_VERSION, createTargetRepo, inspectUpdate } from './fixtures/target-repo.mjs';

const branch = 'night-watch/lodash-4.17.21';

async function withRepo(run) {
  const repo = await createTargetRepo();
  try {
    await run(repo);
  } finally {
    repo.remove();
  }
}

async function assertCleanMain({ git }) {
  assert.strictEqual((await git('branch', '--show-current')).stdout.trim(), 'main');
  assert.strictEqual((await git('status', '--porcelain')).stdout.trim(), '', 'Git tree should be clean');
}

async function versionOnMain({ git }) {
  return JSON.parse((await git('show', 'main:package.json')).stdout).dependencies.lodash;
}

test('an update is committed, merged to main and leaves a clean tree', () => withRepo(async repo => {
  await repo.git('checkout', '-b', branch);
  repo.writePackageJson({ lodash: NEW_VERSION });

  const result = await inspectUpdate(repo, { branch });

  assert.strictEqual(result.outcome, 'updated');
  assert.ok(result.commit, 'Should return commit sha');
  assert.strictEqual((await repo.git('log', '-1', '--format=%s', result.commit)).stdout.trim(), 'Update lodash to 4.17.21');
  assert.strictEqual(await versionOnMain(repo), NEW_VERSION);
  await assertCleanMain(repo);
}));

test('a failed update leaves main unchanged and removes its branch', () => withRepo(async repo => {
  await repo.git('checkout', '-b', branch);
  repo.writePackageJson({ lodash: NEW_VERSION });

  const result = await inspectUpdate(repo, { branch, testsPass: false, realInstall: true });

  assert.strictEqual(result.outcome, 'needs_human');
  assert.strictEqual(await versionOnMain(repo), OLD_VERSION);
  assert.strictEqual((await repo.git('branch', '--list', branch)).stdout.trim(), '');
  await assertCleanMain(repo);
}));

test('a crash after the merge: the finished update is recorded with its own commit', () => withRepo(async repo => {
  await repo.git('checkout', '-b', branch);
  repo.writePackageJson({ lodash: NEW_VERSION });
  const first = await inspectUpdate(repo, { branch });

  const resumed = await inspectUpdate(repo, { branch });

  assert.strictEqual(resumed.outcome, 'updated');
  assert.strictEqual(resumed.commit, first.commit);
  await assertCleanMain(repo);
}));

test('a crash after the commit and before the merge: the update is merged', () => withRepo(async repo => {
  await repo.git('checkout', '-b', branch);
  repo.writePackageJson({ lodash: NEW_VERSION });
  await repo.git('commit', '-am', 'Update lodash to 4.17.21');

  const result = await inspectUpdate(repo, { branch });

  assert.strictEqual(result.outcome, 'updated');
  assert.ok(result.commit);
  assert.strictEqual(await versionOnMain(repo), NEW_VERSION);
  await assertCleanMain(repo);
}));

test('a change in src and test waits for a person: saved on its branch, main unchanged', () => withRepo(async repo => {
  await repo.git('checkout', '-b', branch);
  repo.writePackageJson({ lodash: NEW_VERSION });
  repo.write('src/index.js', 'module.exports = { updated: true };\n');
  repo.write('test/index.test.js', '// test change\n');

  // The second inspection is what a resume after a crash does.
  for (let i = 0; i < 2; i++) {
    const result = await inspectUpdate(repo, { branch, tirionUsed: true });

    assert.strictEqual(result.outcome, 'needs_human');
    assert.ok(result.reason.includes('the change edits tests, a person must check it'));
    assert.strictEqual(result.branch, branch);
    assert.ok((await repo.git('show', `${branch}:src/index.js`)).stdout.includes('updated: true'));
    assert.strictEqual((await repo.git('rev-list', '--count', `main..${branch}`)).stdout.trim(), '1');
    assert.strictEqual(await versionOnMain(repo), OLD_VERSION);
    await assertCleanMain(repo);
    await repo.git('checkout', branch);
  }
}));

test('a change only in src with green tests is merged', () => withRepo(async repo => {
  await repo.git('checkout', '-b', branch);
  repo.writePackageJson({ lodash: NEW_VERSION });
  repo.write('src/index.js', 'module.exports = { updated: true };\n');

  const result = await inspectUpdate(repo, { branch, tirionUsed: true });

  assert.strictEqual(result.outcome, 'updated');
  assert.ok(result.commit);
  assert.ok((await repo.git('show', 'main:src/index.js')).stdout.includes('updated: true'));
  await assertCleanMain(repo);
}));
