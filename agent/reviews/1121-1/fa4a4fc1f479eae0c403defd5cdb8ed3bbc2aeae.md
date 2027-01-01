# Review fa4a4fc1: fix(chat): a new backup strategy is no longer sent to a store that the Free plan does not have

Commit: fa4a4fc1f479eae0c403defd5cdb8ed3bbc2aeae
Repo: console
Branch: 1121-1
Parent: 587761222a376bb3165cf1f3c2856e9ffc80a801
Patch-Id: 8adfed22c501bfd093a19e72301c49046afb1127
Reviewed-At: 2026-12-27T11:59:22Z
Model: claude-haiku-5-5
Cost: $0.0033 USD, 1 call(s), 21.5s
Diff: 4610 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Changes the refusal text for a new backup strategy shown to end users in the chat; a fix, not a new capability.
Dropped: 0
Body-Sig: 1f07a34707879098

## Findings

### fa4a4fc1.1 [medium] packages/cli/src/services/ai/form-tool.ts:262
Anchor: in-diff
Claim: The commit title says a backup strategy is no longer sent to a store the Free plan lacks, but idleStrategyProblem never checks the plan: a Free principal who supplies destination 'hosted' with a cron still gets the strategy accepted, and the hint only fires when cron or destination is missing.
Class: doc-contradicts-code
Resolution: open

### fa4a4fc1.2 [low] packages/cli/src/services/ai/form-tool.ts:262
Anchor: in-diff
Claim: STORE_HINT is appended for every org missing a destination, so a paid org is told that 'the Free plan does not have' the hosted store, which is true but misleading for it, and the hint never says the plan is what matters.
Class: other
Resolution: open

### fa4a4fc1.3 [low] packages/cli/src/services/ai/__tests__/form-backup-hint.test.ts:34
Anchor: in-diff
Claim: The test's ctx principal carries no plan, and the only Free-plan link is an assertion that getPlanLimits('COMMUNITY') has a zero quota; nothing ties the hint to the plan, so the test would pass whatever plan the principal is on.
Class: missing-control-test
Resolution: open
