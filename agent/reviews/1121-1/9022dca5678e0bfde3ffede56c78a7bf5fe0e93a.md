# Review 9022dca5: feat(ai): "don't ask on this copy" for one to eight hours replaces "always here"

Commit: 9022dca5678e0bfde3ffede56c78a7bf5fe0e93a
Repo: console
Branch: 1121-1
Parent: b908e45a72e4d7e97c3eaf331904fd38528be077
Patch-Id: de038953399ae331a1da24ca9e64211baf68c1ac
Reviewed-At: 2026-12-24T19:50:12Z
Model: claude-haiku-5-5
Cost: $0.0117 USD, 1 call(s), 56.1s
Diff: 53542 bytes, 11 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=minor kind=feature why=Replaces the always-allow permission with a timed per-copy 'don't ask' (new capability, old permissions dropped).
Dropped: 0
Body-Sig: 70434da9e0c5fbe8

## Findings

### 9022dca5.1 [medium] packages/cli/src/services/ai/autonomy.ts:219
Anchor: in-diff
Claim: allows() no longer checks the command's pathKey, so one approved caution command on a copy lets every later caution command on that copy run without asking for up to 8 hours (the test 'whatever the command' pins this). Before, an allowance covered only the same command. This widens the gate (S9); the commit states it as intent, so a reviewer must confirm it is wanted.
Class: security
Resolution: not-a-bug | packages/cli/src/services/ai/approval-card.ts:185 dontAskNameOf names a copy only for a caution command outside ALWAYS_ASKS, and ai-routes.ts:289 asks it for every call; the card says not to ask on this copy, operator picture of 2026-12-24 | d778be9d 2026-12-24T19:50:42Z
