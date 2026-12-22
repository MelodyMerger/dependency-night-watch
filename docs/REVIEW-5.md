# Review 5: crash windows found by reading the code

1. night.mjs runWorkflowCycle: with a checkpoint present, resume first and do not run the "nothing to update" check. Today, a crash in the reporter step of the last package leaves the checkpoint unfinished forever.
2. inspector.mjs: a crash after the merge but before the ledger is written makes the resumed inspector fail at `git commit` (nothing to commit), so it reports needs_human for a package that is already merged. Before committing, check whether main already contains the finished update: if the version in package.json on main equals decision.version, record outcome updated with the commit of the merged branch and do not commit again.
3. The same for a crash after the commit but before the merge: the tree is clean and the branch is one commit ahead of main. Go straight to the merge.
4. crew.mjs: the ledger gets its entry in the inspector step. A resumed inspector must not add a second entry (appendLedgerEntry already replaces by name; add a test).
5. Add tests with a real temp git repo for points 2 and 3, and one for point 1 with an injected crew and scout.
