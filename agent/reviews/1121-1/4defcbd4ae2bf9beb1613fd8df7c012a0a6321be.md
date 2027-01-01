# Review 4defcbd4: fix(ci): the id-token exemption covers only the receipt grant

Commit: 4defcbd4ae2bf9beb1613fd8df7c012a0a6321be
Repo: console
Branch: 1121-1
Parent: ce8fcc8cfd8f63aca984dc46428e4314ed5435ba
Patch-Id: a895ed1ff1c181ff7ac5a2e9e6adaedf998d1761
Reviewed-At: 2026-12-05T15:09:23Z
Model: claude-haiku-5-5
Cost: $0.0038 USD, 1 call(s), 34.4s
Diff: 5290 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug,ci why=CI review-gate filter fix with no user-facing release change
Dropped: 0
Body-Sig: 3e1d27b06baa8e82

## Findings

### 4defcbd4.1 [low] .ci/rediacc_ci/quality/bws_pr_path.py:842
Anchor: in-diff
Claim: The beneath-check accepts any grant whose chain runs under a top-level caller and ends at an exempted job, without requiring that grant to be `id-token: write`, so the caller's id-token exemption can stand when the only grant beneath it is some other permission; the docstring says the signer is what the exemption is for.
Class: other
Resolution: fixed 16d988fc6ae9ced5ccda269895be6a1b164c6a10 | d778be9d 2026-12-05T18:09:59Z
