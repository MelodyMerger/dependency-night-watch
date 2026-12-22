# Review 1: bugs to fix

The fake-exec tests pass, but the real run would fail or report wrong things.

1. inspector: `git commit -c user.name=...` is wrong. The flags go before the subcommand: `git -c user.name=... -c user.email=... commit -m ...`. The merge commit needs the same identity flags.
2. inspector: when `mechanic.ok` is false, clean up and return needs_human with mechanic.error as the reason, before any other check.
3. inspector: an update counts only if the installed version from `npm list <pkg> --json --depth=0` equals decision.version exactly. Remove the depVersion shortcuts.
4. inspector: a failed cleanup or failed merge must also return to main in a clean state.
5. After every reset (mechanic start, inspector cleanup) run `npm ci`, because git does not restore node_modules. Log a failure of `npm ci` as an error.
6. exec results carry a non-zero code, they do not reject: `.catch(() => checkout master)` never runs. Drop the master fallback; check `code` and stop with the real stderr.
7. scout: parse errors, or an `error` key in the npm JSON (no network), must throw. Returning [] would report "everything is up to date" when nothing was checked. npm outdated prints an empty string when all is fine: that is the only empty case. Drop the npm audit v1 branch.
8. crew: check the workflow result. When run() or resume() returns a status other than "succeeded", throw with the error text so the loop does not log success.
9. crew: templates cannot call JSON.stringify. Pass objects the way the Omega template engine supports, and add a test that the triage model really receives the package names (scriptedModel records its requests).
10. night/report: writeReport() is called without events, so the report always says "No crashes". Save process starts, resumes and cycle errors to state/events.json (atomic) and render them. The report must show the night's start time from state/night.json, not the first package's time.
11. night: "picked up again from step X of 5" must name the next step (nextNodeIds) with its position among scout, triage, mechanic, inspector, reporter.
12. crash.test.mjs fails or times out. Fix the cause; do not weaken what it proves (kill in mechanic, resume, scout and triage called once, mechanic called again).
13. Add test/integration.test.mjs: a temp git repo with a local file: dependency, or a fake npm in exec but REAL git, proving that inspect() really commits, merges to main and leaves a clean tree, and that a failed update leaves main unchanged.
14. No empty catch blocks, no unused variables, no duplicate default exports.
15. log(): also print the line to the console, so a person watching sees progress.
16. triage: with exact pinned versions npm reports wanted == current. pickFallback must then use latest, and resolveDecision must reject a version equal to current. Packages with no newer version are left out by the scout.
17. demo-target has no .gitignore, so setup-target commits node_modules. Add demo-target/.gitignore (node_modules/). setup-target must check the exit code of every git and npm command and stop with the real error.
18. crash.test.mjs does not prove enough: it kills at the first checkpoint and no longer checks triage. The child must append a line to calls.jsonl from scout, the model turn and mechanic. The parent waits for the mechanic line, sends SIGKILL, then resumes with the real createCrew (fake exec). Assert: scout 1 call, triage 1 call, mechanic 2 calls in total across both processes.
19. README: the pull-the-plug section must describe the real test by hand: `npm start`, close the terminal while the mechanic works, `npm start` again, and look for "picked up again" in runs/night-shift.log.
20. Never write files inside any node_modules folder and never stub a package. Do not install or test demo-target here; it was already tested with the real packages.
