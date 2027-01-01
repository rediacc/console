# Review bb991ab9: fix(land): a batch defers a lease whose cascade rounds reach a dirty input; the plain-status control no longer races

Commit: bb991ab9c449c4ebb0e90b51b9efddcfb5bcbb4a
Repo: console
Branch: 1121-1
Parent: ca47e7941c6034fb99d4f7e0d6c908d6bc388157
Patch-Id: 49371d0fc64c0b93f546a39b6ddeb98b7ecc4838
Reviewed-At: 2026-12-13T04:56:24Z
Model: claude-haiku-5-5
Cost: $0.0040 USD, 1 call(s), 25.5s
Diff: 7259 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes the batch preflight so a dirty input of a cascade round defers the lease; dev CI tooling only.
Dropped: 0
Body-Sig: 3c7c3cf7c3e1c79e

## Findings

### bb991ab9.1 [low] .ci/rediacc_ci/dev/worktree_land_run.py:3591
Anchor: in-diff
Claim: `moved` takes every tracked file matching any chosen artifact's outputs as a changed path, whether or not regenerating that artifact actually changes it, so a lease can be deferred for a dirty input of an artifact the generate step would not re-run.
Class: other
Resolution: fixed b46c3a8035a21f34f0e0b832fa8294f69ff9f8a6 | d778be9d 2026-12-13T13:55:21Z
