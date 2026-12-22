# Review 9: a wrong change was merged in a real cycle

For the nanoid 3 to 6 update nothing was broken. Tirion still changed an unrelated version string in src/index.js from 6.0.0 to 6.0.2 and changed the assertion in test/index.test.js to match. The tests were green because the test itself was changed, and the inspector merged it.

1. inspector: a change that touches test/ is never merged automatically, whether Tirion was used or not. Outcome needs_human, reason "the change edits tests, a person must check it: <files>". This replaces the rule from review 4 point 7. Keep the branch in this case (do not delete it), name it in the ledger (field `branch`) and in the morning report, so the user can look at it. main and node_modules are restored as after any failure.
2. mechanic: change the Tirion prompt. "If the tests are green and the code already uses the package correctly, change nothing. Change only code that <name> broke. Do not edit anything in test/. Do not touch version strings or other packages."
3. mechanic result: `tirionChanged`, the list of files in src/ or test/ that Tirion changed (git status before and after). The report says "Tirion checked it, no change needed" or "Tirion changed: src/index.js".
4. Integration tests with a real temp git repo: a change in src and test ends as needs_human with main unchanged and the branch kept; a change only in src with green tests is merged.
5. README: describe this rule in the section about the inspector.
6. The check for changed files must compare with main (`git diff --name-only main` plus untracked files), not with HEAD. Otherwise a crash after the commit lets a change in test/ through, because the resumed inspector sees a clean tree.
