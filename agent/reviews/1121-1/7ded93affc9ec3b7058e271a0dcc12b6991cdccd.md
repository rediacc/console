# Review 7ded93af: test(sim): the chats about apps go through the real commands, the real form and the real search

Commit: 7ded93affc9ec3b7058e271a0dcc12b6991cdccd
Repo: private/ai-lab
Branch: 1121-1
Parent: 00cb9e1947712ef8d1aad36bc7b5ce9c219f8c74
Patch-Id: 0825fe0f79922480b8ccb4b650a4755b58b9a58f
Reviewed-At: 2026-12-27T19:25:26Z
Model: claude-haiku-5-5
Cost: $0.0085 USD, 1 call(s), 51.6s
Diff: 24297 bytes, 6 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=none why=Test and simulator-only change; no user-facing product behaviour, release note is none.
Dropped: 0
Body-Sig: f6caae1adf0e4f79

## Findings

### 7ded93af.1 [medium] sim/src/blueprints.ts:158
Anchor: in-diff
Claim: offerApps stubs reachOf to () => undefined and asksOf no longer appends the reach question, so the sim's form checks stop producing the public-reach refusal (answer-reach 'Everybody on the internet'), and the test that asserted that refusal was removed from app-scenarios.test.ts (old loop case), so no test can catch a regression of that refusal.
Class: missing-control-test
Resolution: open

### 7ded93af.2 [low] sim/src/simulator.ts:387
Anchor: in-diff
Claim: blueprint show now passes every non-app chat's catalogue.showApp output through appView.appForAi, a behaviour change for all other scenarios that no test in this diff exercises.
Class: missing-control-test
Resolution: open
