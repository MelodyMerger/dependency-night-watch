# Review 2: remaining fixes

1. mechanic: Tirion refuses network access headless, so npm cannot download. Add `--allow-network=registry.npmjs.org`, `--access auto` and `--no-memory-auto-save` to the arguments, before `--prompt`, and assert them in mechanic.test.mjs.
2. mechanic and inspector still fall back to a `master` branch. Remove it: only `main` is supported. Check the exit code of every git command, also inside cleanupFailure, and return or log the real stderr. Remove `.catch(() => {})`.
3. mechanic: when Tirion fails, keep only the last 600 characters of stderr as the error, so the report stays readable. The inspector does the same with failed test output.
4. crash.test.mjs: the reporter uses the same scripted model as triage, so its call is counted as a triage call. Count by request.agent.id. Do not relax the asserted numbers (scout 1, triage 1, mechanic 2).
5. integration.test.mjs: the temp repo needs a .gitignore (node_modules/) and a committed package-lock.json, like the real target.
6. scout: leave out packages whose latest equals current. If npm exits with code 1 and stdout is empty, throw with stderr instead of parsing stderr as JSON.
7. night: the report is written before the cycle.success event; record the event first. A process start after the first one must appear in the report as a restart. Split main() into small functions (SonarQube limits cognitive complexity to 15). The same for renderReport, inspect and resolveDecision: no nested ternaries.
8. reporter: save the paragraph it writes in the ledger entry of that cycle (field `note`) and show it in the morning report under the package.
9. When nothing is left to update, the cycle must not call the LLM: triage and reporter only run when the scout found packages. If that needs a second workflow, keep it simple: night.mjs runs the scout-only check and logs "nothing to update".
