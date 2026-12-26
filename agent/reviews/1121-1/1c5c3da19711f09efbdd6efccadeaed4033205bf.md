# Review 1c5c3da1: fix(ci-runner): the early stop reads every accepted entry of a check, not the first one

Commit: 1c5c3da19711f09efbdd6efccadeaed4033205bf
Repo: console
Branch: 1121-1
Parent: ac8efb5bad5051a6e892b9a7c12949caae4fcf8b
Patch-Id: 60ca3d6d11a7e5b09dbe0fd1d2e8e930b07958dc
Reviewed-At: 2026-12-24T20:35:45Z
Model: claude-haiku-5-5
Cost: $0.0017 USD, 1 call(s), 9.9s
Diff: 2711 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes the check runner's early stop and carried-red counting for gates with several carried entries; developer tooling only.
Dropped: 0
Body-Sig: 8029611c71c846b8

## Findings

### 1c5c3da1.1 [medium] scripts/ci-runner/report.ts:551
Anchor: in-diff
Claim: The new `mine.some((c) => c.findings === '*')` lets a '*' entry in any position cover its gate, but the added selftest only covers '*' as the sole entry (fx:w). A later '*' entry in a multi-entry gate is changed behaviour with no test, so a regression back to first-entry-only logic would not be caught.
Class: missing-control-test
Resolution: open
