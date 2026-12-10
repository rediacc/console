# Review 208caa86: ci: retire the gates that read a live pull-request body (R1)

Commit: 208caa86ae4af8444efdebf61be11be0ba3f4dd0
Repo: console
Branch: 1121-1
Parent: 831f42cd843c781525d6c72778092397eab78c91
Patch-Id: c773605dc3be34dccdf8ecf94651f520777365f3
Reviewed-At: 2026-12-10T12:49:55Z
Model: claude-haiku-5-5
Cost: $0.0108 USD, 1 call(s), 25.2s
Diff: 172891 bytes, 33 files, truncated: yes
Unreviewed: .ci/rediacc_ci/tests/gates/test_no_gate_reads_a_pr_body.py, .ci/rediacc_ci/tests/test_quality_claude_attribution.py, .ci/rediacc_ci/tests/test_quality_plan_implementation.py, .ci/rediacc_ci/tests/test_quality_pr_description.py, .ci/scripts/quality/check_pr_description.py, .github/workflows/ci-quality.yml, CLAUDE.md, docs/ci-overhaul/07-port-brief.md, package.json, scripts/ci-runner/gates.lock.json, scripts/ci-runner/manifest.ts, scripts/ci-runner/trace-ledger.ts, scripts/data/doc-registry.md, scripts/gates/check-pr-epic-block.ts
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=CI gate retirement with no user-facing change; release note is none.
Dropped: 0
Body-Sig: c6e7670b920b00f4

## Findings

### 208caa86.1 [low] .ci/rediacc_ci/quality/claude_attribution.py:228
Anchor: in-diff
Claim: The PR-description attribution check is removed, so a PR body carrying Claude attribution now passes this gate; this follows the R1 operator ruling, but nothing else in the diff re-covers the PR body for attribution.
Class: other
Resolution: not-a-bug | dropping the PR-body read follows the R1 operator ruling ASKED:2026-12-09T09:41Z, as the comment at .ci/rediacc_ci/quality/claude_attribution.py:228 says | d778be9d 2026-12-10T13:06:04Z

### 208caa86.2 [low] .ci/rediacc_ci/quality/pr_head_ref_completeness.py:123
Anchor: in-diff
Claim: MIN_READERS is set to 1, equal to the live reader count, although the comment directly above MIN_SETTER_STEPS says a floor equal to the corpus turns retirements into a red and that the floor sits one below the live count; the reader floor now follows the rule the comment forbids.
Class: doc-contradicts-code
Resolution: not-a-bug | repeat of 048fc469.1: with one live reader a floor one below the count is 0 and zero must stay red; see .ci/rediacc_ci/quality/pr_head_ref_completeness.py:123 | d778be9d 2026-12-10T13:06:04Z
