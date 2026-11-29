# Review 41b9f8e8: test(ebpf): leave legacy netaudit scratch paths alone and pin the sweep, stall state and run length in default-build tests

Commit: 41b9f8e86c2aabde8e0abcfa1e3d537919afecee
Repo: private/renet
Branch: 1121-1
Parent: ffaccbb1d277ebec38e00ff89b9b04e4f0119ea6
Patch-Id: 47c565f8ca1be2d5c3f1eb1a6cdb9931e8ed1bc7
Reviewed-At: 2026-11-29T12:06:14Z
Model: claude-haiku-5-5
Cost: $0.0059 USD, 1 call(s), 30.8s
Diff: 16472 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Test-only change to the renet budget test method; sweep now leaves legacy paths and logs it. Release-Note none.
Dropped: 0
Body-Sig: 8e18044dcb208693

## Findings

### 41b9f8e8.1 [low] pkg/ebpf/netaudit_budget_iperf_test.go:80
Anchor: in-diff
Claim: The second assertion in TestE2EIperfRunLength (got < ramp + 2*windows) is implied by the pinned formula, since e2eIperfRunLength adds a further 10s; any change that breaks it also breaks the line-74 pin, so it adds no independent control.
Class: missing-control-test
Resolution: not-a-bug | private/renet/pkg/ebpf/netaudit_budget_iperf_test.go:74 the second assertion guards intent when the pinned formula is updated, independent of the first | d778be9d 2026-11-29T18:50:27Z
