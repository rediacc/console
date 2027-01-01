# Review cf3ba8b9: test(renet): keep the virt-install dry run from creating system libvirt pools

Commit: cf3ba8b9ecf3e2b1ec0b02565ba2f419ae5cba0b
Repo: private/renet
Branch: 1121-1
Parent: a6dc41ec70354bb7f2db3b713eb5470b58d84498
Patch-Id: a927aa8d4362fc4b7ff16f7e38e89db9374adb4c
Reviewed-At: 2026-12-05T11:52:34Z
Model: claude-haiku-5-5
Cost: $0.0022 USD, 1 call(s), 12.8s
Diff: 4049 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Test-only isolation fix; no user-facing change.
Dropped: 0
Body-Sig: f012f41e47831c55

## Findings

### cf3ba8b9.1 [low] pkg/infra/vm/kvm/windows_test.go:322
Anchor: in-diff
Claim: The Cleanup guard fails the test whenever any pool appears in the system libvirt during the run, including one created by another process on the host, so a concurrent VM provisioning run can make this opt-in test fail with a pool it did not create.
Class: other
Resolution: not-a-bug | private/renet/pkg/infra/vm/kvm/windows_test.go:322 opt-in test documented as exclusive | d778be9d 2026-12-05T12:04:18Z
