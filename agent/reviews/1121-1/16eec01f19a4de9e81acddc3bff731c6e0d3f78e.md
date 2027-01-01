# Review 16eec01f: fix(enterprise): the signer staleness check needs the label and the upload time to agree

Commit: 16eec01f19a4de9e81acddc3bff731c6e0d3f78e
Repo: console
Branch: 1121-1
Parent: b47e9c1679759ed01a3a734c925a72406766252d
Patch-Id: 1dfeac5c9a3b4bea6f0a62f5bfe611738e22a207
Reviewed-At: 2026-12-15T12:59:13Z
Model: claude-haiku-5-5
Cost: $0.0127 USD, 1 call(s), 32.9s
Diff: 12073 bytes, 4 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=CI review-proof fix in .ci/ tooling; no user-facing change.
Dropped: 0
Body-Sig: 5d92eaa1d3789d64

## Findings

### 16eec01f.1 [medium] .ci/rediacc_ci/enterprise/proof.py:619
Anchor: in-diff
Claim: The else branch also runs when the upload time is known and only the fix commit time is unknown (commit_time returns "" for a missing repository), yet the printed basis says "no upload time or fix commit time known", which misdescribes that run.
Class: doc-contradicts-code
Resolution: open

### 16eec01f.2 [low] .ci/rediacc_ci/tests/test_enterprise_proof.py:2053
Anchor: in-diff
Claim: test_signer_asks_the_fix_time_... is named for the unknown-fix-time message but asserts only the prefix "current (basis: release label", so it passes with the wrong "no upload time" wording from proof.py line 619 and never checks the word "only".
Class: missing-control-test
Resolution: open

### 16eec01f.3 [low] .ci/rediacc_ci/enterprise/lab.py:2945
Anchor: in-diff
Claim: A missing signer-fix checkout now makes commit_time return "" instead of failing, so the proof silently drops from upload-time-plus-label to label-only, visible only in the printed basis text.
Class: swallowed-error
Resolution: open
