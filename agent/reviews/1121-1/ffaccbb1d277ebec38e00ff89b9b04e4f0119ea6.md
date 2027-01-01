# Review ffaccbb1: test(ebpf): read the netaudit path counters only once they settle, and refuse exactly a tenth slow

Commit: ffaccbb1d277ebec38e00ff89b9b04e4f0119ea6
Repo: private/renet
Branch: 1121-1
Parent: 4a0cdc428fbbf1f97d69d3e4211e553c6796792f
Patch-Id: 17c77ccc0d59db3763db9cac00e7409d95bd9b77
Reviewed-At: 2026-11-29T12:05:59Z
Model: claude-haiku-5-5
Cost: $0.0025 USD, 1 call(s), 16.3s
Diff: 2615 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Test-only change: fixes the slow-path bound comparison and settles counter reads; no user-facing behaviour changes.
Dropped: 0
Body-Sig: f3e993861b05e802

## Findings

### ffaccbb1.1 [low] pkg/ebpf/netaudit_recordend_root_test.go:279
Anchor: in-diff
Claim: The commit removes the fixed time.Sleep(cacheSettle) before the second reading and relies on the new helper, which returns after 60 ms of stillness; slow-path runs that arrive later (for example a delayed ACK) are then missed, so slow is undercounted and the slow*10 >= fast bound can pass falsely.
Class: other
Resolution: not-a-bug | private/renet/pkg/ebpf/netaudit_recordend_root_test.go:231 three readings 20 ms apart cover the 40 ms delayed ACK; late runs on a cached socket are fast-path | d778be9d 2026-11-29T18:50:34Z
