# Review 5def0d6d: fix(console): reads settle on the result line, and a failed read shows an error with Retry

Commit: 5def0d6dace835ee0c289f1b76ac1cc5d29dc70d
Repo: private/account
Branch: 1121-1
Parent: 3cb280dbf5b5304127f29173bf039b41ae6f0269
Patch-Id: df7dbe024c8ac02166f650f1051ff412531667ba
Reviewed-At: 2026-11-30T19:19:32Z
Model: claude-haiku-5-5
Cost: $0.0096 USD, 1 call(s), 45.9s
Diff: 46003 bytes, 11 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes reads that never settle and job page showing a live job after a failed read.
Dropped: 0
Body-Sig: e03015ff9b14dab9

## Findings

### 5def0d6d.1 [medium] web/src/lib/command-output.ts:155
Anchor: in-diff
Claim: failureText uses `??`, so a failed run whose result.error is an empty string returns '' and the job page's error becomes falsy; the page then shows 'Following live' and Cancel again on a job whose reads have stopped, the reported bug.
Class: other
Resolution: fixed b680b998d15c62b28231e059d1816baa671ab265 | d778be9d 2026-11-30T19:27:04Z

### 5def0d6d.2 [low] web/src/api/console.ts:142
Anchor: in-diff
Claim: In strict mode any stream line whose kind the StreamLineSchema does not know now fails the whole read, where it used to be skipped, so a newer executor that adds a line kind makes every read show an error with Retry; this is intended but is a compatibility change.
Class: other
Resolution: not-a-bug | web/src/api/console.ts:142 intended: an unknown stream line fails the read with Retry instead of hanging a panel forever (the bench defect); the executor and the web ship together in one release, and a new line kind lands with its schema in packages/shared wire.ts | d778be9d 2026-11-30T19:27:04Z
