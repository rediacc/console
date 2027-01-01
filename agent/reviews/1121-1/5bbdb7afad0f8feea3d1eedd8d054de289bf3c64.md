# Review 5bbdb7af: fix(portal): the count of people without a second factor reads the condition of the gate itself

Commit: 5bbdb7afad0f8feea3d1eedd8d054de289bf3c64
Repo: private/account
Branch: 1121-1
Parent: 53564251da2130782a54cdf749f4057b8b086eb1
Patch-Id: 34185563c6fb80b3d4b9434003e567e0ca35ceea
Reviewed-At: 2026-12-26T13:59:17Z
Model: claude-haiku-5-5
Cost: $0.0077 USD, 1 call(s), 51.2s
Diff: 12720 bytes, 4 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Fixes the count of users without a second factor (new, unreleased per Release-Note) and adds rate limits to the tighten routes; no released user-facing change is stated.
Dropped: 0
Body-Sig: b99284bd7eabbf16

## Findings

### 5bbdb7af.1 [medium] src/routes/org-security.ts:294
Anchor: in-diff
Claim: The new POST /security/tighten rateLimit({ limit: 20, windowMs: 60_000 }) and the GET limit at line 276 change live behaviour (a 429 after 20 or 60 calls a minute), but no test in the diff sends enough requests to assert the 429 or the limit's window.
Class: missing-control-test
Resolution: not-a-bug | private/account/src/middleware/rate-limit.ts:1 every limit of a route is bypassed in tests by testModeBypass, and all routes share one limiter | d778be9d 2026-12-26T22:09:00Z

### 5bbdb7af.2 [low] tests/integration/org-security-tighten.test.ts:272
Anchor: in-diff
Claim: `home?.orgId ?? ''` silently binds the passkey's store to an empty org id if the lookup finds no other membership for `elsewhere`, so the test's cross-organization premise (the comment at line 264) is not checked and the test still passes.
Class: missing-control-test
Resolution: open
