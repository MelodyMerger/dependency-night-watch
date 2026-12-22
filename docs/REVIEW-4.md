# Review 4: found in a real run

In a real headless run Tirion was denied `npm install` (its sandbox does not allow a command to reach the network), so no package could ever be updated. Split the mechanic's work:

1. mechanic.mjs: after the reset and `npm ci`, the mechanic itself runs `npm install <pkg>@<version> --save-exact` (add `--save-dev` for devDependencies) through exec. If that fails, return ok:false with the npm error.
2. Then it runs `npm test`. If the tests are green AND the bump is not a major version, return ok:true with tirionUsed:false. No model is needed for that.
3. For every major bump, and whenever the tests are red, hand the change to Tirion: "The package <name> was updated from <current> to <version> and is already installed. Do not install anything and do not change versions. Test output: <last 1500 characters>. Check that the code in src and test still uses the package correctly, fix what broke, never weaken or delete a test, run npm test, do not commit." Return tirionUsed:true.
4. Drop --allow-network. Keep --access auto and --no-memory-auto-save.
5. The scout's package entry must reach the mechanic, so it knows `current` and `type`.
6. The ledger entry and the morning report say for each package whether Tirion worked on it.
7. The inspector also rejects a change that touches test/ without Tirion having been used, and any change to a package version other than the chosen one in package.json.
8. Update mechanic and inspector tests: green minor (Tirion not called), red minor (called), major (called), npm install failure.
9. README: describe this split honestly, and the crew table too.
