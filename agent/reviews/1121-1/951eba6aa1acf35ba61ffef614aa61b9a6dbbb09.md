# Review 951eba6a: feat(unblock): hold ids as JSON, stale step-line notice, bare Plan-Box staff rows

Commit: 951eba6aa1acf35ba61ffef614aa61b9a6dbbb09
Repo: console
Branch: 1121-1
Parent: 12eb37d95b13dad9890890da89f956a46fe2d5ea
Patch-Id: 28a3d775dd7eba1ff1fde7bf32acc28b5c9ccb12
Reviewed-At: 2026-12-08T14:01:35Z
Model: claude-haiku-5-5
Cost: $0.0060 USD, 1 call(s), 36.0s
Diff: 13258 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=feature why=Internal operator tooling for the unblock gatherer; no user-facing or release-noted change.
Dropped: 0
Body-Sig: 87956a2a8fe08360

## Findings

### 951eba6a.1 [medium] scripts/dev/unblock_facts.py:1266
Anchor: in-diff
Claim: plan_box_printed returns {} whenever worklist.py --plan-boxes exits non-zero, and staff_rows then silently builds the Plan-Box line itself, so the Staff rows section quotes a line the verb never printed (the spawn guard may refuse it) with no warning that the verb failed.
Class: swallowed-error
Resolution: open

### 951eba6a.2 [low] scripts/dev/unblock_facts.py:1262
Anchor: in-diff
Claim: No test exercises plan_box_printed's default path or its rc != 0 fallback: every staff_rows test passes a lambda for printed_for, so a regression in the real verb call or in the failure path would not fail the suite.
Class: missing-control-test
Resolution: open

### 951eba6a.3 [low] scripts/dev/unblock_facts.py:1195
Anchor: in-diff
Claim: The OSError branch that sets stale = "" when the step log's stat() fails in print_proof_timings has no test, and print_staff_rows wired into main() under `if survey_path:` has no test either.
Class: missing-control-test
Resolution: open
