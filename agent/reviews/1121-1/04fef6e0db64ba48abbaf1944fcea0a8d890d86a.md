# Review 04fef6e0: fix(ai-lab): the simulated agent grant names every grand repo instead of "*"

Commit: 04fef6e0db64ba48abbaf1944fcea0a8d890d86a
Repo: private/ai-lab
Branch: 1121-1
Parent: 3d5a760bafcb8075cebc1532440044163704e2e9
Patch-Id: 18869c7067256334d7d106acff49226c6d50ece5
Reviewed-At: 2026-12-22T17:10:11Z
Model: claude-haiku-5-5
Cost: $0.0025 USD, 1 call(s), 13.4s
Diff: 10971 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug,docs why=Simulator and test harness repair under private/ai-lab; no product-facing change.
Dropped: 0
Body-Sig: 7a4cfd9fe9941e0e

## Findings

### 04fef6e0.1 [high] sim/src/toolhost.ts:117
Anchor: in-diff
Claim: The grandNames filter keeps repos where `!repo.grand` holds, so the grant names the non-grand repos while the comment and commit say it names the grand repos; grand-repo changes stay refused with AGENT_OPT_IN_MISSING, so the S0 scenario is not repaired.
Class: doc-contradicts-code
Resolution: not-a-bug | sim/src/world.ts:186 repo.grand is the name of the parent a fork came from, so a repo without it IS a grand repo and the filter keeps the grands, as the comment says | d778be9d 2026-12-23T02:10:25Z

### 04fef6e0.2 [medium] sim/src/__tests__/toolhost-grant.test.ts:18
Anchor: in-diff
Claim: The test rebuilds the grand list with the same `!repo.grand` filter, so it passes under the inverted selection and cannot catch the wrong-repo grant; its `grands.length > 0` check only proves some non-grand repo exists.
Class: missing-control-test
Resolution: open
