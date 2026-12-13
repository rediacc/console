# Review 27a368fa: test(ci): test_preview_account_isolation.py runs extractChannel instead of grepping for a fixed subdomain

Commit: 27a368fa635e0f30ccd5a9aa1e2eaffc9ffc1e21
Repo: console
Branch: 1121-1
Parent: 0ef34a0129055173ca51f21a1b37b31bd8c2d9d4
Patch-Id: 1843170c679293f23aa94276148de5b5839d0e60
Reviewed-At: 2026-12-13T08:12:39Z
Model: claude-haiku-5-5
Cost: $0.0025 USD, 1 call(s), 11.7s
Diff: 3495 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Test-only change to the CI test suite; no user-facing behaviour changes.
Dropped: 0
Body-Sig: 07b53862973518bd

## Findings

### 27a368fa.1 [low] .ci/rediacc_ci/tests/test_preview_account_isolation.py:176
Anchor: in-diff
Claim: The helper runs node with --input-type=module-typescript; on a Node release without TypeScript type stripping the subprocess exits non-zero and check=True makes the test fail, so the test depends on the CI node version and does not fall back to any check.
Class: other
Resolution: open
