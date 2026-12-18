# Review 3c1ba7cf: feat(repository): classify repository paths from container mounts

Commit: 3c1ba7cfe754d993ef3dae8d4df5ef8aed2122a1
Repo: private/renet
Branch: 1121-1
Parent: 25c100f9e347b48c12ec4108a1713a2adb7b9584
Patch-Id: 347d5173dca6fb89f533f5f480d49f72c59df034
Reviewed-At: 2026-12-16T12:43:31Z
Model: claude-haiku-5-5
Cost: $0.0035 USD, 1 call(s), 20.4s
Diff: 6888 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=feature why=Internal classifier with no caller wired yet and no user-facing change (Release-Note: none).
Dropped: 0
Body-Sig: 53f907bd1633e242

## Findings

### 3c1ba7cf.1 [medium] pkg/repository/pathclass.go:77
Anchor: in-diff
Claim: The escape guard `strings.HasPrefix(path.Clean(m.HostPath), "..")` also drops legitimate names that merely start with two dots (e.g. a writable mount `..pgdata:/var/lib/postgresql/data`), so that mount is silently ignored and its contents are classed config, the exact misclassification this commit fixes; no test covers such a name.
Class: other
Resolution: fixed 4bb7656bc50aced87ae7e36ddd0c51d333346641 | d778be9d 2026-12-18T11:35:51Z

### 3c1ba7cf.2 [medium] pkg/repository/pathclass.go:80
Anchor: in-diff
Claim: A writable mount whose host path is the repository root (e.g. `.:/var/lib/postgresql/data`) gives empty parts and is skipped, so the whole repository, which holds a live database, is classed config and a file-level merge would not refuse it.
Class: other
Resolution: fixed 4bb7656bc50aced87ae7e36ddd0c51d333346641 | d778be9d 2026-12-18T11:35:52Z
