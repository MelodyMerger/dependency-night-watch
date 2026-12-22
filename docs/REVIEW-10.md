# Review 10

1. DANGER, already reverted by hand in package.json: the test script deleted runs/ and state/ before and after the tests. runs/ holds the log of the real night, so running the tests would have destroyed it. No script and no test may ever delete runs/ or state/ of the project.
   The right way: test/setup.mjs creates a temp folder with fs.mkdtempSync and sets process.env.WATCH_DATA_DIR to it. The test script becomes `node --import ./test/setup.mjs --test test/*.test.mjs`, so no test can reach the real folders. Add a test: with WATCH_DATA_DIR set, a file placed in a fake project's runs/ folder is untouched and the log goes to WATCH_DATA_DIR. The crash-child fixture must use the temp folder too.
2. inspect() in inspector.mjs is still about 200 lines. Split it: `checkDependencies(pkgJson, mainPkg, decision)` returns the first problem as text or null and handles dependencies and devDependencies in one loop, `needsHuman(...)` does the cleanup and builds the result, `commitChange(...)`. Keep the behaviour.
3. createRetryingFetch in crew.mjs: move it to src/retry.mjs and split it into parseDelay(response, body) and the loop. A thrown network error (fetch failed, connection reset) is retried in the same way as a 503: the wifi may drop at night. No empty catch.
4. Test point 3 with a fetch that throws twice and then answers.
