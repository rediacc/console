# Review 32fdaa8d: style(cli): omitKey for the reversibility contract copy, a schema message fallback and as const on two test arrays

Commit: 32fdaa8d43bdfc586cc71afcaaa26141ef0b4fb8
Repo: console
Branch: 1121-1
Parent: 0a647aa94dfa8d9d4643d2597dc98e8a8d8386ff
Patch-Id: a5a3121bd8534fb03bca5ecbaff2e3a55b7a572e
Reviewed-At: 2026-12-21T04:58:37Z
Model: claude-haiku-5-5
Cost: $0.0017 USD, 1 call(s), 7.2s
Diff: 6068 bytes, 4 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Lint-rule cleanup with no user-facing behaviour change; only an unreachable error fallback text changes.
Dropped: 0
Body-Sig: f92336cbaf5a1a93

## Findings

### 32fdaa8d.1 [low] packages/cli/src/commands/repo-secret.ts:361
Anchor: in-diff
Claim: When safeParse fails with an empty issues array, the thrown ValidationError now carries the raw ZodError.message (serialized JSON of the issues) instead of the former 'Invalid secret' text; the path is practically unreachable and no test covers it.
Class: other
Resolution: open
