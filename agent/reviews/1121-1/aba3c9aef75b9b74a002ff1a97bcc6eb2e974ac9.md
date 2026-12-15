# Review aba3c9ae: fix(release): run the ring preview stage under the preview keys and refuse a named-company release that deploys nothing

Commit: aba3c9aef75b9b74a002ff1a97bcc6eb2e974ac9
Repo: console
Branch: 1121-1
Parent: 0c61b5b7de528d3ee4cf7bf9494588762fa5c04c
Patch-Id: c651b97785ec226305cfb7b9abbe28afdffa98e0
Reviewed-At: 2026-12-15T19:08:17Z
Model: claude-haiku-5-5
Cost: $0.0058 USD, 1 call(s), 31.4s
Diff: 21535 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Release tooling fix: adds the release-preview secret profile and makes a named company that is not deployed exit 1 instead of 0.
Dropped: 0
Body-Sig: 623ac56bcfe4458c

## Findings

### aba3c9ae.1 [low] .ci/rediacc_ci/release/rings_run.py:685
Anchor: in-diff
Claim: The `company is None` branch of unreached_reason returns the reason without the exact reaching command, although the commit message and the function docstring promise every unreached named company gets that command.
Class: doc-contradicts-code
Resolution: fixed e992ba464818ce2ffd954e608325c7b9d09113d1 | d778be9d 2026-12-15T22:55:29Z

### aba3c9ae.2 [low] .ci/rediacc_ci/release/rings_run.py:759
Anchor: in-diff
Claim: When no --company is given and nothing is due, the run now breaks silently; the removed `nothing due` line was the only output for that case, so a scheduled run that deploys nothing prints nothing and no test pins the new silence.
Class: missing-control-test
Resolution: fixed e992ba464818ce2ffd954e608325c7b9d09113d1 | d778be9d 2026-12-15T22:55:30Z
