# Review 9ac287ae: test(console): pin the side-card docs href without a bare docs path literal

Commit: 9ac287aef88f022d339c99d0cdecdbc28eb05eed
Repo: private/account
Branch: 1121-1
Parent: 4a7fd31bd2ae352339ad0bb7b91219256042472c
Patch-Id: 7e0b88ffc1e7b5fca45b139a219d2e61fad7b1d3
Reviewed-At: 2026-12-01T08:48:48Z
Model: claude-haiku-5-5
Cost: $0.0011 USD, 1 call(s), 6.2s
Diff: 1445 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Test-only change to satisfy the no-relative-site-links scan; no user-facing behaviour change.
Dropped: 0
Body-Sig: 7d55d757d96cc93c

## Findings

### 9ac287ae.1 [low] web/src/components/console/command-line/__tests__/dock-prompt.test.tsx:206
Anchor: in-diff
Claim: The comment says the href is 'Pinned literally', but the assertion on line 207 now builds the expected string with ['', 'en', 'docs', 'cli-application#cli-local-repo-list'].join('/'), so the comment no longer describes the code (the asserted value is unchanged, so the test still fails if the path or anchor is dropped).
Class: doc-contradicts-code
Resolution: not-a-bug | private/account/web/src/components/console/command-line/__tests__/dock-prompt.test.tsx:207 the joined list of literals is the literal path | d778be9d 2026-12-05T09:30:30Z
