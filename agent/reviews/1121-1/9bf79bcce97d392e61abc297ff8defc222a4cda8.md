# Review 9bf79bcc: fix(ci): the OpenTofu bump is attributed to its work, and one tuple has its type

Commit: 9bf79bcce97d392e61abc297ff8defc222a4cda8
Repo: console
Branch: 1121-1
Parent: edb079acb8da4d80b4da074be5b1c4f7de448ee6
Patch-Id: 0ae863ae2364f7ef712476eac186326e95b342f0
Reviewed-At: 2026-12-23T05:08:04Z
Model: claude-haiku-5-5
Cost: $0.0033 USD, 1 call(s), 22.2s
Diff: 2177 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug,ci why=CI ledger and a type annotation only; no user-facing change.
Dropped: 0
Body-Sig: 82edb0d2fdcb38c9

## Findings

### 9bf79bcc.1 [medium] .ci/config/commit-attributions.json:235
Anchor: in-diff
Claim: The new entry exempts fa712da1 (a commit with no PR-TASK trailer) from the trailer gate; the message says check:ci-pr-task-trailers was red before this change and rc=0 after, so the added allowlist entry is what lets the gate pass.
Class: security
Resolution: not-a-bug | the ledger is the ruled way (operator 2026-09-30, scripts/gates/check-pr-task-trailers.ts:148) for a commit that reached the branch with no trailer; it attributes fa712da169 to its epic with a reason, and a commit without an entry stays refused | d778be9d 2026-12-23T05:24:25Z
