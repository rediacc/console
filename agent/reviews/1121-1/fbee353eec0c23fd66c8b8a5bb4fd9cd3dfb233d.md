# Review fbee353e: fix(ci): restore os.loadavg if the poison-reach check throws

Commit: fbee353eec0c23fd66c8b8a5bb4fd9cd3dfb233d
Repo: console
Branch: 1121-1
Parent: 8d5265bd3eeef964345df4a5e151e8db0facfb06
Patch-Id: 941dae9c49c7657acf113434fed7d5235c117635
Reviewed-At: 2026-11-29T13:01:40Z
Model: claude-haiku-5-5
Cost: $0.0014 USD, 1 call(s), 8.4s
Diff: 1236 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=CI selftest harness fix only; the release note says CI tooling only, no user-facing change.
Dropped: 0
Body-Sig: 2ca9295baa017565

## Findings

### fbee353e.1 [medium] scripts/ci-runner/run.ts:4134
Anchor: in-diff
Claim: The new catch branch that restores os.loadavg on a throw from loadGateFor is never exercised by the selftest, so the commit's stated verification (selftest rc 0) cannot show the restore works and the branch could regress unnoticed.
Class: missing-control-test
Resolution: fixed eb61b0459e635587ba5b7f7b438ef6d0b4ed4549 | d778be9d 2026-11-29T13:04:01Z
