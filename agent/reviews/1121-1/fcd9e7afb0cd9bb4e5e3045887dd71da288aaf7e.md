# Review fcd9e7af: fix(land): the land-queue drainer carries at most 12 leases per batch

Commit: fcd9e7afb0cd9bb4e5e3045887dd71da288aaf7e
Repo: console
Branch: 1121-1
Parent: cb74b22dfba0ce1d934941ecb7594308c5c3e02d
Patch-Id: e146136895052a90bc7c4e8639c62832de3f6fa5
Reviewed-At: 2026-12-09T14:51:21Z
Model: claude-haiku-5-5
Cost: $0.0069 USD, 1 call(s), 42.5s
Diff: 19054 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Caps batch size and splits oversized entries; a bug fix in the landing drainer with no user-facing release note.
Dropped: 0
Body-Sig: 2f6f184f53acc74e

## Findings

### fcd9e7af.1 [medium] .ci/rediacc_ci/dev/land_queue.py:10
Anchor: in-diff
Claim: The module docstring still says the drainer 'takes every pending entry of the same session' into ONE batch over all their lease ids, but the new BATCH_LEASE_CAP merge stops at 12 ids, so the documented behaviour is wrong for any backlog above 12.
Class: doc-contradicts-code
Resolution: open

### fcd9e7af.2 [medium] .ci/rediacc_ci/dev/land_queue.py:937
Anchor: in-diff
Claim: _split_head appends the 'split' event (which drops the source's ids past the cap) before the remainder's 'enqueue' event; a crash or kill between the two appends leaves the remainder ids in no pending entry, so those queued leases silently leave the queue.
Class: other
Resolution: open
