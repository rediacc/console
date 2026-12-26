# Review a6d93bac: fix(land-queue): a landed lease holds no dependents back and claims no repair area

Commit: a6d93bac617ca7efbbdfd7c2b28d5bee8559c263
Repo: console
Branch: 1121-1
Parent: b342819e8be2127f3e74705933dab3f73e3e98f2
Patch-Id: 03db1429ae8a72c62486f5b6e4bb0115ee72d744
Reviewed-At: 2026-12-11T15:39:13Z
Model: claude-haiku-5-5
Cost: $0.0064 USD, 1 call(s), 43.0s
Diff: 10092 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal landing tooling fix (release note none); no user-facing change.
Dropped: 0
Body-Sig: f760697cb9005050

## Findings

### a6d93bac.1 [medium] .ci/rediacc_ci/dev/worktree_land_run.py:3559
Anchor: in-diff
Claim: `lease_unlanded` documents None as 'the reader cannot say (the caller then reads the plain history)', but when `wl._repo_plan` returns None for every repo the loop skips them all and `return found` gives [], so the caller treats the lease as fully landed and never falls back.
Class: doc-contradicts-code
Resolution: fixed 836d5122b7af47ea5a060161b31f00cf28395f74 | d778be9d 2026-12-12T05:03:29Z

### a6d93bac.2 [medium] .ci/rediacc_ci/tests/test_dev_land_queue_deferred.py:560
Anchor: in-diff
Claim: Both new tests replace the real reader (`lq._still_unlanded` and `run.lease_unlanded`) with monkeypatches, so no committed test exercises `worktree_land_run.lease_unlanded`, its `_repo_plan` loop, or its None fallback; a regression in that reader would still pass.
Class: missing-control-test
Resolution: fixed 47e130089bca81313326c1cd7e6b3a5096341594 | d778be9d 2026-12-13T11:11:51Z

### a6d93bac.3 [low] .ci/rediacc_ci/dev/worktree_land_run.py:3566
Anchor: in-diff
Claim: `_tree_unlanded` derives the lease id from `pathlib.Path(tree).name`; if a lease tree directory is not named by its lease id, the record is never found, `lease_unlanded` returns None, and the old plain-history reading silently returns.
Class: other
Resolution: not-a-bug | .ci/rediacc_ci/dev/worktree_land_run.py:3707 and :3718 and :3735: every caller builds the tree as WORKTREES_REL / <lease id>, so the directory name is the lease id by construction | d778be9d 2026-12-11T16:44:27Z

### a6d93bac.4 [low] .ci/rediacc_ci/dev/worktree_land_run.py:3560
Anchor: in-diff
Claim: `lease_unlanded` turns OSError and ValueError from reading a corrupt or unreadable record into None and falls back to plain history, while the unchanged `lease_repair_trailers` docstring says a record that cannot be read raises RuntimeError so an enqueue never guesses.
Class: doc-contradicts-code
Resolution: fixed 836d5122b7af47ea5a060161b31f00cf28395f74 | d778be9d 2026-12-12T05:03:30Z

### a6d93bac.5 [low] .ci/rediacc_ci/dev/land_queue.py:252
Anchor: in-diff
Claim: `_still_unlanded` returns None for any common dir not named `.git`, so such a layout silently takes the old plain-history reading without any signal.
Class: other
Resolution: not-a-bug | .ci/rediacc_ci/dev/worktree_lease.py:499 _main_checkout refuses a root whose .git is not a directory, and land_plan (worktree_lease.py:1337) reads only records under <root>/.git/, so the fallback changes no reachable case | d778be9d 2026-12-11T16:00:42Z
