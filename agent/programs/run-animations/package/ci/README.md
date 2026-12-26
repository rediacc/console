# CI: run-animation coverage

`check-animation-coverage.mjs` is a reference implementation. Move it to wherever your CI scripts live, and replace `loadRegistry()` with the real command registry.

## Rules it enforces

- Every command in the registry has a spec (or `excluded` with a reason).
- Every spec is valid. Stricter rules apply as the status moves up: `verified` needs steps that map to internal steps, end states and source files; `implemented` also needs fixtures and snapshots.
- No spec points at a command that doesn't exist (renames are caught here: add `aliases` or rename the file).
- **Ratchet.** `coverage-baseline.json` lists the known gaps. A gap that isn't in the baseline fails the build, for example a new command without a spec or a spec whose status went down. An entry in the baseline that is no longer a gap fails the build too, so the list only ever shrinks.

## First run

```sh
# Demo with the outside-in inventory shipped in this package:
node ci/check-animation-coverage.mjs --registry-tsv data/command-inventory.tsv --update-baseline
node ci/check-animation-coverage.mjs --registry-tsv data/command-inventory.tsv

# Real repo: point it at the real registry, then commit the baseline
node ci/check-animation-coverage.mjs --registry-cmd "node scripts/list-commands.mjs" --update-baseline
```

`--target verified` makes the ratchet count `verified` as done. That's useful as an early milestone, before any family is implemented.

## In CI

See `github-workflow.example.yml`. Post the markdown report as a PR comment, so each PR shows coverage going up.
