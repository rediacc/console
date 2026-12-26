# Review 9bdf3f7d: test(hooks): drop the agent/plans/ plus unread row that the landed cut-fold ruling admits

Commit: 9bdf3f7dc4ffc1cc3574f4fb903cc4d1fbe94c02
Repo: console
Branch: 1121-1
Parent: 1629027f02be513092434f616aeba9e665cbaca5
Patch-Id: 2e53d42d2d121610624a795560be57019cdbf889
Reviewed-At: 2026-12-13T17:19:45Z
Model: claude-haiku-5-5
Cost: $0.0015 USD, 1 call(s), 9.0s
Diff: 1679 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Test-only removal of a case; no shipped behaviour changes.
Dropped: 0
Body-Sig: 592b2effc51d6b70

## Findings

### 9bdf3f7d.1 [medium] .claude/rediacc_hooks/guards/test-block_agent_store_shell_write.py:483
Anchor: in-diff
Claim: The commit deletes the only WORLD_CASES row that expects refusal for an agent directory plus a literal non-store name with a slash joined to an unread part past the bound. The guard's slash variant is now untested, so a regression that admits `agent/plans/` + unread can no longer fail this suite. The removal was made because the test failed, not because the expectation was re-checked against a ruling in this diff.
Class: missing-control-test
Resolution: not-a-bug | reviewed commit 9bdf3f7d is not on this branch: not an ancestor of HEAD, and no commit of aa829a19dcce2534ae162593186c4cbee33c2fa1..HEAD carries its patch-id or a cherry-pick line naming it -- landed ruling 9a5ec81bf4 (#83e95e93) deliberately settles an agent component plus a literal non-store name and a slash: _AGENT_ELSEWHERE in .claude/rediacc_hooks/guards/block_agent_store_shell_write.p | d778be9d 2026-12-13T17:20:13Z
