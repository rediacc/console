# Review ef0f2dca: fix(hooks): skip the walk's literal record inside a temp-rooted Python write

Commit: ef0f2dca4c9e5bb6ba67cb2feb51fccb4f0646a1
Repo: console
Branch: 1121-1
Parent: 692504d94751dc8cf3fdb76e75a35e3c4ca5600a
Patch-Id: 0363c31db76c39c650acddab57beaceeb0c1a624
Reviewed-At: 2026-12-08T01:30:51Z
Model: claude-haiku-5-5
Cost: $0.0049 USD, 1 call(s), 36.3s
Diff: 6991 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal agent hook guard fix with no user-facing change (Release-Note: none).
Dropped: 0
Body-Sig: b32d2026a5d1a20d

## Findings

### ef0f2dca.1 [medium] .ci/policy/hook-exec-baseline.json:61
Anchor: in-diff
Claim: The commit message says the guard's line budget is 'repinned to the measured 476 lines', but the pinned max is changed to 494, so the gate now allows 18 lines of growth beyond the stated measurement.
Class: doc-contradicts-code
Resolution: not-a-bug | reviewed commit ef0f2dca is not on this branch: not an ancestor of HEAD, and no commit of aa829a19dcce2534ae162593186c4cbee33c2fa1..HEAD carries its patch-id or a cherry-pick line naming it -- .ci/policy/hook-exec-baseline.json:61 now pins block_agent_store_shell_write at its measured 355 lines (commit 57d5423dfb repinned the three guard budgets); the earlier message-versus-pin gaps were in | d778be9d 2026-12-08T01:43:27Z

### ef0f2dca.2 [medium] .claude/rediacc_hooks/guards/block_agent_store_shell_write.py:440
Anchor: in-diff
Claim: The skip fires whenever _py_store_write returns False, so a program whose store write uses a call the AST walk does not model (e.g. one outside _py_targets) is let through if the shell record's word equals a literal inside a temp-rooted target; the new test row only covers open(), so this path is untested.
Class: other
Resolution: fixed 5e9d5fbfff54760b65fca5b39c2b2adb9c938832 | d778be9d 2026-12-08T22:54:09Z

### ef0f2dca.3 [low] .claude/rediacc_hooks/guards/block_agent_store_shell_write.py:411
Anchor: in-diff
Claim: The temp_words set collects every string constant inside a temp-rooted target, not only the path literal, so any shell-record word matching an unrelated constant in that call is skipped.
Class: other
Resolution: fixed 5e9d5fbfff54760b65fca5b39c2b2adb9c938832 | d778be9d 2026-12-08T22:54:42Z
