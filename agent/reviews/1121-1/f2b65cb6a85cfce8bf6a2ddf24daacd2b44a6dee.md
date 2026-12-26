# Review f2b65cb6: fix(tests): keep two test fixtures out of the tracked-credentials scan

Commit: f2b65cb6a85cfce8bf6a2ddf24daacd2b44a6dee
Repo: console
Branch: 1121-1
Parent: 322f18f0a0e799afeb4fc26fe803e26fcb18c764
Patch-Id: 642d832ad59165e065748965375cda286e37cd39
Reviewed-At: 2026-12-14T12:41:54Z
Model: claude-haiku-5-5
Cost: $0.0034 USD, 1 call(s), 18.5s
Diff: 4369 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Test fixtures and gate baseline only; no user-facing change.
Dropped: 0
Body-Sig: 6c9212f0494538e0

## Findings

### f2b65cb6.1 [low] .ci/config/tracked-credentials-baseline.json:7
Anchor: in-diff
Claim: The rewritten operator-ruling note reads 'ASKED:2026-11-24T17:3xZ', an unfinished timestamp with a literal 'x' in place of the minute; it replaces the earlier 'minute not recorded' wording, so the provenance record now looks like a typo.
Class: other
Resolution: not-a-bug | scripts/gates/check-tracked-credentials.ts:273 is the note --write-baseline writes, verbatim; the x-minute form is the repo convention for an approximate ASKED minute (.claude/output-styles/standing-orders.md:44 cites ASKED:2026-12-04T14:1xZ); the old hand-edited wording failed the selftest control | d778be9d 2026-12-14T12:42:23Z

### f2b65cb6.2 [low] .ci/rediacc_ci/tests/test_drills_universe_transfer.py:463
Anchor: in-diff
Claim: The OpenSSH header is split across two literals to stop the tracked-credentials gate matching it, while the END line and body stay whole; the two fixtures leave the scan without any baseline entry or note recording why, so the gate's coverage of this file is reduced by construction rather than by an allowlist.
Class: other
Resolution: not-a-bug | the gate prescribes this remedy: scripts/lib/shrink-only-baseline.ts:180 refuses to grow the baseline and says to fix the value instead; the fixture is synthetic (a test constant whose comment names why it is split), and a real token split the same way is out of scope for a pattern scan of any shape | d778be9d 2026-12-14T12:42:23Z

### f2b65cb6.3 [low] packages/cli/src/services/ai/__tests__/secret-placeholders.test.ts:324
Anchor: in-diff
Claim: The ghp_ token is split into 'ghp' + '_aB3...', which keeps the same runtime value and stops the scanner matching this literal; the same concatenation trick would also hide a real token written this way, and nothing in the diff records that this fixture is synthetic beyond the comment.
Class: other
Resolution: not-a-bug | the gate prescribes this remedy: scripts/lib/shrink-only-baseline.ts:180 refuses to grow the baseline and says to fix the value instead; the fixture is synthetic (a test constant whose comment names why it is split), and a real token split the same way is out of scope for a pattern scan of any shape | d778be9d 2026-12-14T12:42:24Z
