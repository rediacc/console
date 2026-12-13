# Review c1eba26f: test(cli): two red tests on the tip follow the code they pin

Commit: c1eba26fab0b3594c5ae1aaa6feff9d13af0ab51
Repo: console
Branch: 1121-1
Parent: aab9acc8b6df48c415fc08fbb5ce4b36005ff441
Patch-Id: 3d53e1d8ea940550a585b62d5d63333533c1d583
Reviewed-At: 2026-12-13T07:18:20Z
Model: claude-haiku-5-5
Cost: $0.0016 USD, 1 call(s), 10.3s
Diff: 1441 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Test-only change; no user-facing CLI behaviour altered.
Dropped: 0
Body-Sig: 269716f330214d4e

## Findings

### c1eba26f.1 [low] packages/cli/src/__tests__/cli-remote-offline.test.ts:199
Anchor: in-diff
Claim: The added line `process.env.RDC_ALLOW_STORED_KEY = '1';` duplicates the unchanged assignment at line 202 that already sets the same variable before the same rdc call, so this hunk changes no test behaviour, and the commit message's claim that the test 'now sets RDC_ALLOW_STORED_KEY=1' to fix a red run is not explained by this diff.
Class: other
Resolution: open
