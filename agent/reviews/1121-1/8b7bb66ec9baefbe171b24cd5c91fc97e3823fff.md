# Review 8b7bb66e: fix(ci-runner): a gate's memory counts a shared page once

Commit: 8b7bb66ec9baefbe171b24cd5c91fc97e3823fff
Repo: console
Branch: 1121-1
Parent: 82f9aedda84d30232abf64ae41d7e7e4743cbcda
Patch-Id: 8a7100e10dfe1b14263be3dca5468d1e67b41445
Reviewed-At: 2026-12-23T20:03:09Z
Model: claude-haiku-5-5
Cost: $0.0069 USD, 1 call(s), 58.1s
Diff: 40075 bytes, 8 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal CI scheduler fix (PSS instead of summed RSS for gate memory); no user-facing change.
Dropped: 0
Body-Sig: 2b171b06a704703f

## Findings

### 8b7bb66e.1 [low] scripts/ci-runner/mem-sample.ts:65
Anchor: in-diff
Claim: A live process whose smaps_rollup is readable but has no Pss line is counted as 0, as if it had exited, so its gate's summed PSS is silently low and the figure is still written; only an all-zero gate is suppressed by PssPeaks.of.
Class: other
Resolution: open

### 8b7bb66e.2 [low] scripts/ci-runner/mem-sample.ts:136
Anchor: in-diff
Claim: Any exception from live() or readPss() (for example a transient readdir failure) ends the sampler for the rest of the run without re-arming, so later gates get no new readings and no error is reported.
Class: swallowed-error
Resolution: open
