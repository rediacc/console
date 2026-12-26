# Review 12af1f99: fix(ci): the script resolver reads through the dist-lock wrapper and its sh -c body

Commit: 12af1f996d86d7e14dbdcb1d0fcd77fbe4c0ba72
Repo: console
Branch: 1121-1
Parent: f956e60c8be629f77b9c405bdac39506b7a00fb6
Patch-Id: 5582391f433dc67941ef56c08b8b38ac1d165be0
Reviewed-At: 2026-12-22T05:36:39Z
Model: claude-haiku-5-5
Cost: $0.0048 USD, 1 call(s), 33.3s
Diff: 4695 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug,ci why=Repairs CI gate resolver behaviour only; no user-facing release change.
Dropped: 0
Body-Sig: a92415ad0a759fe0

## Findings

### 12af1f99.1 [medium] scripts/gates/check-ci-parity.ts:112
Anchor: in-diff
Claim: DIST_LOCK_RE starts with `(?:\S*\/)?with-dist-lock\.mjs` and has no `\b` before the name, so any path ending in with-dist-lock.mjs (e.g. a file elsewhere in the repo) or any name like `xwith-dist-lock.mjs` is unwrapped and its sh -c body counted as CI coverage, not only scripts/with-dist-lock.mjs.
Class: security
Resolution: fixed a12e3e967918b6304f1638a51a9967b482b5a95c | d778be9d 2026-12-22T05:39:51Z

### 12af1f99.2 [low] scripts/gates/check-ci-parity.ts:109
Anchor: in-diff
Claim: The comment says 'Only this named wrapper is read through', but DIST_LOCK_RE accepts any directory prefix and an unanchored name, so the comment states a narrower behaviour than the regex implements.
Class: doc-contradicts-code
Resolution: fixed a12e3e967918b6304f1638a51a9967b482b5a95c | d778be9d 2026-12-22T05:39:52Z
