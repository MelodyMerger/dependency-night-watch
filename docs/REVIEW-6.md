# Review 6

1. mechanic.mjs: `current` falls back to the made-up version '4.17.15'. Remove it. If the current version is unknown, treat the change as major, so Tirion checks it.
2. mechanic.mjs: the test output for Tirion is `stderr || stdout`. npm prints its own error on stderr, so the real test failure on stdout is lost. Send stdout and stderr joined, last 1500 characters. Same in the inspector's failure reason (last 600).
3. inspector.mjs: point 7 of review 4 is only half done. Compare dependencies and devDependencies in package.json with `git show main:package.json`: every package except the chosen one must be unchanged, and none may be added or removed. Remove the empty `catch { // ignore }`: an unreadable package.json is needs_human.
4. mechanic.test.mjs lost the checks for the git reset, the 12 minute timeout and the Tirion arguments (--access auto, --no-memory-auto-save). Put them back in the red minor test. Add tests for points 1 to 3.
