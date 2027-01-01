# Review b06ccaa6: feat(hooks): the Stop hook names every set-aside lease by its blocker, even while a batch runs

Commit: b06ccaa68b2c7d0daf29f4e22081ac0c8c8bf8eb
Repo: console
Branch: 1121-1
Parent: 48e148fb797a072d71ac4d4e890b781776539f0f
Patch-Id: 157429fa4afc08e3f5a296427346cd35fd8ba766
Reviewed-At: 2026-12-19T06:31:32Z
Model: claude-haiku-5-5
Cost: $0.0079 USD, 1 call(s), 40.8s
Diff: 34725 bytes, 5 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=feature why=Agent Stop-hook tooling only; release note says none, so no user-facing change.
Dropped: 0
Body-Sig: 6381f9e493233c3a

## Findings

### b06ccaa6.1 [medium] .claude/hooks/stop/wl_checks.py:4606
Anchor: in-diff
Claim: The new worktree_check branch (the got-keys gate, the skip set, the block-versus-advice split at SETASIDE_BLOCK_SECONDS) has no test: the commit's new tests only call wl_landqueue helpers directly, so a regression in this wiring that stops the block from firing would still pass the suite.
Class: missing-control-test
Resolution: fixed 153220833469b74f7b0e4e4b2e477d9676f045c3 | d778be9d 2026-12-19T07:50:52Z

### b06ccaa6.2 [low] .claude/hooks/stop/wl_landqueue.py:829
Anchor: in-diff
Claim: setaside_class excludes only hold, hand-resolution and DIRT reasons, not the staged-changes deferral (land_queue.STAGED_RE) that the staged check already names; if its reason text matches none of the other patterns, that lease falls into OTHER and is named twice, with a second advice and a 30-minute block.
Class: other
Resolution: fixed 153220833469b74f7b0e4e4b2e477d9676f045c3 | d778be9d 2026-12-19T07:50:53Z
