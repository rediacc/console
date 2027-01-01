# Review 842dceef: fix(i18n): reword the ceph provisioning failure and translate the RBD stuck-client messages

Commit: 842dceef7add0ffd2a9cfec7cfb6d5dd0bb33597
Repo: private/renet
Branch: 1121-1
Parent: e138966770eca4e335add6a7c91db30bfdc73a2b
Patch-Id: 9b547e19debb61231c9f8d6b224e6cb657639beb
Reviewed-At: 2026-12-01T07:21:24Z
Model: claude-haiku-5-5
Cost: $0.0090 USD, 1 call(s), 21.3s
Diff: 67106 bytes, 16 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=ops up now fails on Ceph provisioning errors and the stuck-RBD messages are localized; a user-visible behaviour change in dev tooling.
Dropped: 0
Body-Sig: 38a127f32bcb2ac9

## Findings

### 842dceef.1 [low] cmd/renet/ops_up.go:530
Anchor: in-diff
Claim: The Ceph failure is now re-created with errors.New(i18n.Tf(..., err)), which formats err with %v instead of wrapping it with %w, so errors.Is/errors.As on the value returned by orchestrateCluster no longer reach the original *rbdStuckError or other causes.
Class: other
Resolution: fixed d55fa3f3a32a676178c44bca07c01b9f6cb7e29f | d778be9d 2026-12-01T07:32:30Z
