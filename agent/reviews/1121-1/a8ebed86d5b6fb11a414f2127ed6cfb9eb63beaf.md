# Review a8ebed86: fix(delete): an idle Docker that serves no repository does not stop the delete of an app with the same network number

Commit: a8ebed86d5b6fb11a414f2127ed6cfb9eb63beaf
Repo: private/renet
Branch: 1121-1
Parent: 43a2a5add2854f68978859652780ac1fef5f2783
Patch-Id: 78b3db343169f24576d3ec112102eae2418bcedd
Reviewed-At: 2026-12-31T04:22:44Z
Model: claude-haiku-5-5
Cost: $0.0041 USD, 1 call(s), 19.5s
Diff: 17218 bytes, 8 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes a delete refusal for an unused Docker service that shares the network number; no new capability.
Dropped: 0
Body-Sig: 8d236524cbad2917

## Findings

### a8ebed86.1 [medium] cmd/renet/repository_delete_netid_guard.go:64
Anchor: in-diff
Claim: idleUnitWithoutRepository discards the error from repository.DaemonUnitOwner; when the unit cannot be read, owner is "" and the delete treats the ID as an idle Docker, so it proceeds and returns network 0 instead of refusing the delete for a service it could not check.
Class: swallowed-error
Resolution: fixed ea3acbb94fb9dc11c3e08e710ec10af5317b4c72 | d778be9d 2026-12-31T04:48:58Z
