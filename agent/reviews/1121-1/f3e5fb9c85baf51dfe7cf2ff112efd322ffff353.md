# Review f3e5fb9c: fix(kube): an uninstalled cluster leaves no CSI keys and no snapshot controller

Commit: f3e5fb9c85baf51dfe7cf2ff112efd322ffff353
Repo: private/renet
Branch: 1121-1
Parent: 021dc65b7a022e20408cbd23e04c7eb85e98de11
Patch-Id: 751656d05b11f2490701eb2913c3f0ae2c0666f7
Reviewed-At: 2026-12-24T05:37:40Z
Model: claude-haiku-5-5
Cost: $0.0130 USD, 1 call(s), 45.9s
Diff: 102429 bytes, 22 files, truncated: yes
Unreviewed: pkg/kube/csidriver/cluster_remove_test.go, pkg/kube/distro/uninstall.go, pkg/kube/distro/uninstall_test.go
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes leftover CSI keys and snapshot controller after cluster uninstall; no new public capability beyond the fix.
Dropped: 0
Body-Sig: 08795d0582579cd8

## Findings

### f3e5fb9c.1 [medium] pkg/kube/csidriver/cluster_remove.go:57
Anchor: in-diff
Claim: removeUnits returns the services that did not stop, but RemoveCluster only uses that list inside removeKubeconfigFolder, so when a stuck service's folder is dropped from names (another node on the machine uses that name) no error is returned and the uninstall reports success while the service still runs inside the mount.
Class: swallowed-error
Resolution: open
