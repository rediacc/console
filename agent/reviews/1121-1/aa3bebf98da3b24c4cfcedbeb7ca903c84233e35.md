# Review aa3bebf9: fix(console): a session open on a starting executor answers a coded retryable 503, and the browser opens again after its Retry-After

Commit: aa3bebf98da3b24c4cfcedbeb7ca903c84233e35
Repo: private/account
Branch: 1121-1
Parent: f4d1cab4eca6229f3a1d2c140cab0025fc799d54
Patch-Id: e753558926a8ddbba8d35729733bbb995a656bb8
Reviewed-At: 2026-12-01T08:49:26Z
Model: claude-haiku-5-5
Cost: $0.0066 USD, 1 call(s), 37.3s
Diff: 17797 bytes, 5 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes a session open that hangs on a cold executor start by answering a retryable 503 and having the browser retry.
Dropped: 0
Body-Sig: 3627f94ac9b02ec0

## Findings

### aa3bebf9.1 [low] src/routes/console-executor.ts:93
Anchor: in-diff
Claim: keepRunning's `work.catch(() => undefined)` silently drops a failure of the background session open after the 503 was sent, with no log, so a failed start leaves no trace for operators.
Class: swallowed-error
Resolution: fixed 6a03f4845e0a66523f3e0e7ca3e4d76b518a5a3a | d778be9d 2026-12-05T09:29:02Z

### aa3bebf9.2 [low] src/routes/console.ts:629
Anchor: in-diff
Claim: When the open is kept running after a starting 503, its eventual sessionId is discarded (nothing reads the response), and the browser's retry opens another session, so each starting refusal can leave an unclaimed executor session behind.
Class: other
Resolution: open
