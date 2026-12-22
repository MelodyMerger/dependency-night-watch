# Review 8

1. Tests must never write into the project's own runs/ or state/ folders: runs/ is only for the log of the real night. The new test in crash.test.mjs calls runWorkflowCycle, which writes runs/ and state/ in the current folder. Make the folder configurable (one function in store.mjs, `dataPath(...parts)`, based on process.env.WATCH_DATA_DIR or the current folder, used by logger, store, night, report and crew) and give every test its own temp folder. Add a test script guard: the full test run leaves no runs/ or state/ folder behind.
2. inspector.mjs repeats the SonarQube request three times and the merge twice. SonarQube fails the main branch above 3% duplicated lines. Split inspect() into small functions: readSonarStatus, mergeIntoMain, versionInMain, verifyChange. Each with cognitive complexity below 15 and without nested ternaries.
3. The commit recorded for an already merged package must be the update commit, not the merge commit.
4. No empty catch blocks and no `// ignore`: log or return the error.
5. README: say that the demo target is a small app in demo-target/ with old pinned packages, copied to work/target by `npm run setup-target`.
