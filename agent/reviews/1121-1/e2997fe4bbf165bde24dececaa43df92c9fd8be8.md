# Review e2997fe4: fix(hooks): the dropped-lease check stands down outside a git repo instead of raising a note

Commit: e2997fe4bbf165bde24dececaa43df92c9fd8be8
Repo: console
Branch: 1121-1
Parent: 5d1c5f7b636b38063f6f19ff9ec7b71b05e07968
Patch-Id: cdbecbe04e5b85bf725891ccca3f275ef5ac4ac9
Reviewed-At: 2026-12-07T06:14:29Z
Model: claude-haiku-5-5
Cost: $0.0043 USD, 1 call(s), 20.4s
Diff: 3317 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal Stop hook robustness fix; Release-Note none, no user-facing change.
Dropped: 0
Body-Sig: a08ee1a27c0efcd6

## Findings

### e2997fe4.1 [medium] .claude/hooks/stop/wl_landqueue.py:80
Anchor: in-diff
Claim: check_at catches every RuntimeError from common_dir, so a git failure inside a real repo (not only a non-git root) now returns [] and the dropped-lease check reports nothing, with no note.
Class: swallowed-error
Resolution: open

### e2997fe4.2 [medium] .claude/hooks/stop/wl_checks.py:3772
Anchor: in-diff
Claim: The reported bug is in worktree_check, but the only new test calls LQ.check_at directly; no test runs worktree_check on a non-git root to confirm the 'check raised' note is gone, so reverting this one-line call change would still pass the suite.
Class: missing-control-test
Resolution: open

### e2997fe4.3 [low] .claude/rediacc_hooks/tests/test_wl_landqueue.py:107
Anchor: in-diff
Claim: The new test assumes tmp_path is outside any git repo; if the temp directory ever sits inside a repo, common_dir succeeds and the assertion fails for a reason unrelated to the stand-down path.
Class: missing-control-test
Resolution: open
