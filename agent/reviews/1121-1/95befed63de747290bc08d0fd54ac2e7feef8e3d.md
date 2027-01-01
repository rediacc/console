# Review 95befed6: feat(license): the license scan says whether an app is mounted

Commit: 95befed63de747290bc08d0fd54ac2e7feef8e3d
Repo: private/renet
Branch: 1121-1
Parent: c017fb62f4ea06b7c336b17f740f9f25bb966a97
Patch-Id: 4d443d6c5faa848ca164a94c2bd5bf9bb47a3a91
Reviewed-At: 2026-12-24T11:35:42Z
Model: claude-haiku-5-5
Cost: $0.0028 USD, 1 call(s), 19.3s
Diff: 4862 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=feature why=Adds a mounted field to the license-scan JSON; the commit states Release-Note none and the user-facing change ships in the rdc half.
Dropped: 0
Body-Sig: fdf2ec6fbf14a1b1

## Findings

### 95befed6.1 [medium] cmd/renet/repository_license_scan.go:56
Anchor: in-diff
Claim: scanRepoMounted returns false on any error from repository.NewRepository or repo.IsMounted with no log, so a repository that is in use but whose mount probe fails is reported as unmounted and the background refresh never asks for its first licence.
Class: swallowed-error
Resolution: fixed 37b13affae47c37f92d036ef789a344db729a0c3 | d778be9d 2026-12-24T12:00:05Z
