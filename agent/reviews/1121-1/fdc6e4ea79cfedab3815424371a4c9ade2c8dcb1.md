# Review fdc6e4ea: fix(ci): run.ts selftest covers `--list --json` and the load gate's wiring, and selftest() regains its doc block

Commit: fdc6e4ea79cfedab3815424371a4c9ade2c8dcb1
Repo: console
Branch: 1121-1
Parent: 83bccf10307fb7f7b1f9ccc32e51b87f5d0563f7
Patch-Id: 88f4d300c1580f8119aec41425f0bd01a7c15e3e
Reviewed-At: 2026-12-05T10:03:30Z
Model: claude-haiku-5-5
Cost: $0.0040 USD, 1 call(s), 23.3s
Diff: 9768 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Selftest-only change in the CI runner; no user-facing behaviour changes, and the load condition is logically equivalent to the inline one it replaced.
Dropped: 0
Body-Sig: 49c1281e647dee32

## Findings

### fdc6e4ea.1 [low] scripts/ci-runner/run.ts:5531
Anchor: in-diff
Claim: The runGraph call site `load: loadGateFor(opts.jobs, grantFromEnv() !== undefined)` is not exercised by the new control, which only calls loadGateFor directly. A mis-wiring here (for example a constant `false` for the grant argument) would still pass selftest, although the commit message says the load gate's wiring is covered.
Class: missing-control-test
Resolution: open
