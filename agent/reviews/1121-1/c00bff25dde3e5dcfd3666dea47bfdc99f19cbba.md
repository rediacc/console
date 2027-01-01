# Review c00bff25: fix(ci): the wider time limit ends by itself, and an outage of tunnels needs a registered tunnel

Commit: c00bff25dde3e5dcfd3666dea47bfdc99f19cbba
Repo: console
Branch: 1121-1
Parent: 8d1ee48ef7610a340e46471c91652e4b1abb47a3
Patch-Id: 3a59374957a441b1477c3d0177e301b9d97bf6c3
Reviewed-At: 2026-12-30T09:48:07Z
Model: claude-haiku-5-5
Cost: $0.0109 USD, 1 call(s), 56.1s
Diff: 32520 bytes, 11 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug,ci why=CI gate, outage wrapper and guard changes only; no user-facing release change.
Dropped: 0
Body-Sig: d223d3950476e438

## Findings

### c00bff25.1 [medium] .ci/rediacc_ci/ci/quick_tunnel_outage.py:54
Anchor: in-diff
Claim: is_registered has no test of its own and no negative case: the only main-level test writes the REGISTERED line into cf.log, so an is_registered that always returned True would still pass every test, and the new registration gate could not be shown to refuse a tunnel that never registered.
Class: missing-control-test
Resolution: fixed bd824591944f13c86fe158b004a42b7f6073799a | d778be9d 2026-12-30T10:12:44Z

### c00bff25.2 [low] .claude/rediacc_hooks/guards/block_roundlog_truncate.py:494
Anchor: in-diff
Claim: The new comment says a name beside `+` no longer counts as text, but the commit also moves the Add-side collection after _bound_operands, so the Add operands are no longer seen by that step; the test added for this (the `open(T + '', 'w')` case) only checks a refusal, not that the name T stays unexempted when a + sits beside it.
Class: missing-control-test
Resolution: not-a-bug | .claude/rediacc_hooks/guards/block_roundlog_truncate.py:494 the Add sides are collected after the names on purpose, so a name beside + is never bound as text; the refusal test on open(T + '', 'w') is the observable outcome of exactly that | d778be9d 2026-12-30T10:12:47Z

### c00bff25.3 [low] .claude/rediacc_hooks/guards/block_roundlog_truncate.py:174
Anchor: outside-diff
Claim: The hand-raised guard budget in hook-exec-baseline.json goes from 2169 to 2183 (+14), while the diff stat shows this guard file netting only +2 lines (+4 -2), so the gate is left about 12 lines of unmeasured headroom.
Class: other
Resolution: not-a-bug | .ci/policy/hook-exec-baseline.json:174 equals the measured line count of .claude/rediacc_hooks/guards/block_roundlog_truncate.py:1, so there is no headroom; the budget had lagged behind earlier growth | d778be9d 2026-12-30T10:13:17Z

### c00bff25.4 [low] scripts/gates/check-lane-budget.ts:3179
Anchor: in-diff
Claim: raisedCeilingFindings is wired into main() by the new `add('timeout', [...])` line, but no test calls main or checks that this finding reaches the gate output; the selftest exercises only the pure function, so removing the wiring would leave every check green.
Class: missing-control-test
Resolution: not-a-bug | scripts/gates/check-lane-budget.ts:3180 is the call and :4102 tests the function at its three dates; the other timeout findings are wired and tested the same way | d778be9d 2026-12-30T10:12:48Z
