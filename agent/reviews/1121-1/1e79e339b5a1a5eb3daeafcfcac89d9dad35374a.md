# Review 1e79e339: feat(account): register, sweep and retire the original-repository count

Commit: 1e79e339b5a1a5eb3daeafcfcac89d9dad35374a
Repo: private/account
Branch: 1121-1
Parent: 7bb60b18dc543bf4636e5f768fc337e1da559a11
Patch-Id: 68937ec4ba02e7d2d4e52de412961f2b479f7873
Reviewed-At: 2026-12-02T11:31:02Z
Model: claude-haiku-5-5
Cost: $0.0072 USD, 1 call(s), 42.5s
Diff: 26480 bytes, 8 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=feature why=Retired originals free their repository-cap place immediately and a nightly sweep drops stale rows; user-visible cap behaviour changes.
Dropped: 0
Body-Sig: ff6f2f5f81fe3278

## Findings

### 1e79e339.1 [medium] tests/integration/seat-repo-caps.test.ts:468
Anchor: in-diff
Claim: The comment says a page of 40 makes the sweep take 'four full pages and a short fifth', but 150 stale rows at 40 per page are three full pages (120) and a short fourth page (30), so the sweep runs four statements, not five. The commit message's 'over five pages' repeats the same error.
Class: doc-contradicts-code
Resolution: fixed d1ea011a0de5ab4c988897a9d8a7a012e5353975 | d778be9d 2026-12-06T12:50:06Z

### 1e79e339.2 [low] src/services/repository-count.service.ts:230
Anchor: in-diff
Claim: If a caller passes pageSize <= 0, `changes < pageSize` is never true (0 < 0 is false), so the for(;;) loop never returns and the nightly sweep spins forever; the old fixed `limit` had no such loop.
Class: other
Resolution: fixed 0fa479643db17bb2b0ffeb96a1dbb0189923f2a5 | d778be9d 2026-12-06T12:50:07Z

### 1e79e339.3 [low] src/entry/cloudflare.ts:527
Anchor: in-diff
Claim: The old sweep deleted at most 500 rows per nightly run; the new loop drains the whole backlog inside one scheduled waitUntil, so a large backlog can run past the Worker's scheduled-handler time limit (rows already deleted stay deleted, so the next night resumes, but the run fails).
Class: other
Resolution: open
