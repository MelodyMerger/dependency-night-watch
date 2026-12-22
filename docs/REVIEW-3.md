# Review 3: SonarQube quality gate (ERROR on main)

The gate fails: 12.7% duplicated lines on new code, limit 3%. Open issues:

1. test/integration.test.mjs, 34 duplicated lines: the two tests repeat the temp repo setup. Move it to one helper function.
2. src/setup-target.mjs, 20 duplicated lines: the same exit-code check after every command. Use one helper `run(cmd, args)` that throws an Error with the real stderr; main catches once and sets process.exitCode.
3. src/exec.mjs S4036: call taskkill by its fixed path, path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'taskkill.exe').
4. src/triage.mjs S8786: the code-fence regular expression backtracks. Drop it: take the text from the first `{` to the last `}` and JSON.parse that.
5. test/fixtures/crash-child.mjs S8707: the folder comes from process.argv and is used to write files. Resolve it and check that it is inside os.tmpdir() before use, otherwise throw.
