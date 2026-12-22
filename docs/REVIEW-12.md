# Review 12: finish reviews 10 and 11 (only src/inspector.mjs and tests)

3 tests fail. In src/inspector.mjs:

1. commitChange always uses the message "Needs review: update ...". Add a parameter `message`. A normal update uses `Update <name> to <version>`. The `git log --grep` for an already merged package searches for that same normal message (--fixed-strings).
2. In inspect(), when verifyRes.keepBranch is true: first commit on the branch with the message `Needs review: update <name> to <version>` (skip the commit if `git status --porcelain` is empty, after a crash), then clean up without deleting the branch. The result has outcome needs_human, the reason, `branch` with the branch name and `commit` with the commit on that branch.
3. needsHuman gets an optional last parameter `extra` that is merged into the result.
4. checkDependencies: one loop over ['dependencies', 'devDependencies'] instead of four copies.
5. The integration test "change in src and test" also checks that `git show <branch>:src/index.js` contains the change and `git rev-list --count main..<branch>` is 1.
6. Add test/retry.test.mjs: a fetch that throws twice and then answers is retried, with an injected sleep. And a test that the log goes to WATCH_DATA_DIR and not to the runs folder of the current directory.
