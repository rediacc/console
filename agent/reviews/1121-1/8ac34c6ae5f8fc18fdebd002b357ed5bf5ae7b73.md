# Review 8ac34c6a: fix(ci): release lists page at 25, an asset 5xx is an outage, a definite 404 is not infra

Commit: 8ac34c6ae5f8fc18fdebd002b357ed5bf5ae7b73
Repo: console
Branch: 1121-1
Parent: 756be94d7a931e7512f048b8b2bc6e998cbbefb6
Patch-Id: 3d1f00fe6d96352841666484ada6c1843ce46721
Reviewed-At: 2026-12-09T12:48:24Z
Model: claude-haiku-5-5
Cost: $0.0117 USD, 1 call(s), 75.5s
Diff: 22947 bytes, 7 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug,ci why=Agent CI tooling fix (release note none); no user-facing change.
Dropped: 0
Body-Sig: bf9bdf3b3cb9d0ac

## Findings

### 8ac34c6a.1 [low] .ci/rediacc_ci/ci/ci_diagnose.py:144
Anchor: in-diff
Claim: The comment still says every external gate's red 'must read as the upstream's failure rather than as an unknown', but the same commit makes a definite 4xx detail line (e.g. `-> HTTP 404, after 1 attempt(s)`) no longer match upstream-unreachable, so that red now reads as something else.
Class: doc-contradicts-code
Resolution: open

### 8ac34c6a.2 [low] scripts/lib/upstream.ts:139
Anchor: in-diff
Claim: askReleaseList now issues up to 4 page requests per list (previously 1 per_page=100 request), so each pin gate repository costs about four times the GitHub API calls; the commit does not account for the unauthenticated rate limit this can exhaust.
Class: other
Resolution: open

### 8ac34c6a.3 [low] scripts/lib/pins/drivers/selftest.ts:803
Anchor: in-diff
Claim: The new paging controls cover only pages 1 and 2 with a short page ending the walk; nothing checks that the RELEASES_DEPTH cap (100 releases) stops the walk, or that a short-page or empty later page stops it, so a regression in the stop condition would still pass.
Class: missing-control-test
Resolution: open
