# Review fd12caf9: test(secrets): no child process of a test reaches the live OpenBao

Commit: fd12caf95efd3bc4fc6fd5d0f6134c12b9ffff25
Repo: console
Branch: 1121-1
Parent: 00f1886220553f261612148ffacc82ad206bb95d
Patch-Id: 1bd50ad2492b1090dc892ce561813f650a10b030
Reviewed-At: 2026-12-24T22:54:47Z
Model: claude-haiku-5-5
Cost: $0.0038 USD, 1 call(s), 23.2s
Diff: 6884 bytes, 4 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Test-isolation hardening only; no user-facing change, release note is none.
Dropped: 0
Body-Sig: 221684088e73b390

## Findings

### fd12caf9.1 [medium] conftest.py:769
Anchor: in-diff
Claim: The comment says every child that inherits this environment finds a closed OpenBao address, but the `real_bws_store` early `return` (line 712) runs before the BAO_ADDR pin at line 770, so a test marked `real_bws_store` whose child reads OpenBao gets the live address. The commit message's 'Every test now runs with' has the same gap.
Class: doc-contradicts-code
Resolution: open
