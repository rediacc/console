# Review d2acfe67: fix(hooks): refuse a launch the walk left unopened past its nesting cap

Commit: d2acfe6789c3a6989eecabe2eefb38d8be1b45a1
Repo: console
Branch: 1121-1
Parent: 48091f47d642aef55a44e1d71aea0e5a01e954c7
Patch-Id: 76e044e56c7d73868bf49eda3d8ce63b0924166f
Reviewed-At: 2026-12-15T17:59:48Z
Model: claude-haiku-5-5
Cost: $0.0056 USD, 1 call(s), 41.1s
Diff: 4539 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal hook guard fix only; Release-Note none, so no user-facing change.
Dropped: 0
Body-Sig: d8658890d1ea25a9

## Findings

### d2acfe67.1 [low] .claude/rediacc_hooks/guards/block_worktree_add.py:2798
Anchor: in-diff
Claim: The unopened-launch check runs before `_refusal`, so any command the walk cannot open past the cap is refused with UNOPENED_MESSAGE even where `_refusal` would have allowed it (for example a benign non-git command in a scratch repo); no test covers a benign non-git command past the cap.
Class: missing-control-test
Resolution: open

### d2acfe67.2 [low] .claude/rediacc_hooks/guards/block_worktree_add.py:2751
Anchor: in-diff
Claim: The commit message says the baseline bumps (block_worktree_add 2788 -> 2802 and the two tip reds) are in `.ci/policy/hook-exec-baseline.json`, which is listed in Owns-Reported, but the STAT and diff contain only the two hook files, so a budget gate on that baseline may not match the code.
Class: other
Resolution: open
