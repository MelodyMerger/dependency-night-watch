# Review 11

1. inspector: when a change edits tests, the branch is kept but nothing was committed, and `git reset --hard` in the cleanup throws the change away. The user finds an empty branch. Commit the change on its branch first (same identity options, message "Needs review: update <name> to <version>"), then go back to main. The integration test must check that `git show <branch>:src/index.js` contains the change, that the branch is one commit ahead of main, and that main is unchanged.
2. mechanic: the new Tirion prompt lost its context. It must start with: "The package <name> was updated from <current> to <version> and is already installed. Do not install anything." and end with "Run npm test. Do not commit." Keep the new rules in between. Assert name, both versions, "Do not install" and "Do not commit" in mechanic.test.mjs.
3. inspector: `git log --grep "Update <name>"` also matches other packages with the same beginning (ms, ms-x). Use the full message "Update <name> to <version>" with --fixed-strings.
4. The mechanic also returns the Tirion output (`tirionSummary`) into the workflow, checkpoint and reporter prompt. Keep only its last 1000 characters, to save tokens.
