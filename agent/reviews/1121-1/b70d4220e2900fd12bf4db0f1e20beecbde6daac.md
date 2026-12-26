# Review b70d4220: fix(hooks): the Stop hook's land queue readers drop a lease the queue set aside

Commit: b70d4220e2900fd12bf4db0f1e20beecbde6daac
Repo: console
Branch: 1121-1
Parent: 4d9320c5398c8d605fd67b6b1502e50858bee63c
Patch-Id: 7f7d5933a61797c34e2c99ba128090feab070848
Reviewed-At: 2026-12-13T12:54:15Z
Model: claude-haiku-5-5
Cost: $0.0081 USD, 1 call(s), 47.3s
Diff: 22850 bytes, 9 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Stop-hook land-queue reader fix in dev tooling; the commit says Release-Note none.
Dropped: 0
Body-Sig: fd50105d2a12775d

## Findings

### b70d4220.1 [low] .claude/rediacc_hooks/tests/test_wl_set_aside_sweep.py:147
Anchor: in-diff
Claim: The last line `assert json.dumps(asked)` only checks that a list serialises to a string, which is always true, so it adds no control over the land_queued_for behaviour it closes.
Class: missing-control-test
Resolution: open

### b70d4220.2 [low] .claude/hooks/stop/wl_landqueue.py:131
Anchor: in-diff
Claim: The live_entries docstring says it lists every lease of a live entry, 'the reading of queued_ids', but the new code now drops set-aside leases from the result, which the docstring does not mention. (Line number is approximate; the docstring is the one under `def live_entries`.)
Class: doc-contradicts-code
Resolution: open
