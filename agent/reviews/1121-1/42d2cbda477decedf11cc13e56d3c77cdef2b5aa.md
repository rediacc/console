# Review 42d2cbda: feat(kube): always nest kubepods under rediacc.slice via the kubelet cgroup-root flag

Commit: 42d2cbda477decedf11cc13e56d3c77cdef2b5aa
Repo: private/renet
Branch: 1121-1
Parent: 4505fe5cea7ffe4a6074f5882066a9b3d06d39e8
Patch-Id: 5565f313dabfe2f954fec374e183366cd7dd2019
Reviewed-At: 2026-12-02T12:10:16Z
Model: claude-haiku-5-5
Cost: $0.0030 USD, 1 call(s), 17.9s
Diff: 6845 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=minor kind=feature why=Always-on kubelet cgroup-root is a new runtime capability per the release note; no user-facing API change beyond that.
Dropped: 0
Body-Sig: 60f03d1fc737f662

## Findings

### 42d2cbda.1 [medium] pkg/kube/distro/k3s.go:40
Anchor: in-diff
Claim: The comment says the k3s unit's ExecStartPre enables every controller kubelet needs (including hugetlb) before kubelet starts, but this commit touches no unit file (STAT lists only distro.go and k3s.go); if that ExecStartPre does not already exist, kubelet fails to start with the 'missing controllers: hugetlb' error the old comment documents, on every node.
Class: doc-contradicts-code
Resolution: not-a-bug | private/renet/pkg/daemon/k3s_systemd.go:49 the ExecStartPre enabling the controllers including hugetlb exists | d778be9d 2026-12-05T09:26:37Z

### 42d2cbda.2 [medium] pkg/kube/distro/k3s.go:196
Anchor: in-diff
Claim: kubeletArgs now unconditionally emits --kubelet-arg=cgroup-root=/rediacc for every install, fork and migrate, a changed behaviour for all nodes, but the commit adds or changes no test asserting the flag is always present (the STAT shows no test file changed).
Class: missing-control-test
Resolution: open
