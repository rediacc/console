# Review 273cb9be: fix(hooks): the worktree guard no longer reads a worktree used as a name as the git subcommand

Commit: 273cb9be66e732db2901df9bbfab9efbc1ccf961
Repo: console
Branch: 1121-1
Parent: 8a0682da84ea4b547299ce947a53000f36b4f387
Patch-Id: f86943b080e041465855e30367798c416f9c467e
Reviewed-At: 2026-12-08T02:26:36Z
Model: claude-haiku-5-5
Cost: $0.0039 USD, 1 call(s), 27.9s
Diff: 3964 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal hook guard fix with no user-facing change; release note says none.
Dropped: 0
Body-Sig: 77b84e510290eaf9

## Findings

### 273cb9be.1 [medium] .claude/rediacc_hooks/guards/block_worktree_add.py:1672
Anchor: in-diff
Claim: The new NAME_USE and MEMBER_OF skip branches in _runs_git_phrase add no test row in this commit: the test-file diff only changes the mutation plant for the git-word condition, so no case such as `{ worktree: 1 }`, `worktree.add(x)` or `snap.worktree` beside a git call is shown to be allowed now.
Class: missing-control-test
Resolution: fixed 2e8dea494cc905f143d26682baf3fa40068fb15a | d778be9d 2026-12-11T10:56:31Z
