# Review adea23cb: fix(ci-runner): a failed gate's memory stands in until a run passes

Commit: adea23cb7fea46b64bc0e9b10e9eb7510bcf3cab
Repo: console
Branch: 1121-1
Parent: d4de9b2682246572236351f9852b377beb90fa34
Patch-Id: 20db6cbf4bfa354e7104bceb8ab70dfea91d7475
Reviewed-At: 2026-12-23T19:58:07Z
Model: claude-haiku-5-5
Cost: $0.0052 USD, 1 call(s), 32.0s
Diff: 9376 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug,ci why=Internal CI scheduler fix for the failed-gate memory budget; the commit says no customer sees it.
Dropped: 0
Body-Sig: b69adb91b0602e0b

## Findings

### adea23cb.1 [medium] scripts/ci-runner/run.ts:4768
Anchor: in-diff
Claim: The selftest comment says a red run's failed gate 'gains nothing', but this commit makes costsFrom budget the failed gate mem-red at its failed PSS (rssMb 9000, memMethod 'pss', asserted at the new CONTROL block), so the comment states the wrong behaviour.
Class: doc-contradicts-code
Resolution: open
