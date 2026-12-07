# Review c0c5bfbf: fix(cli): repo create and repo fork refuse a name whose slug equals another repo's

Commit: c0c5bfbf0642b806442bddffb53bcb2dd7d6ee03
Repo: console
Branch: 1121-1
Parent: 25c84828b3dd9abffea3befe3fd9b9dffe8fba1f
Patch-Id: f1831207a041dabb59479c4c0a9bfe4227372b1b
Reviewed-At: 2026-12-05T09:49:51Z
Model: claude-haiku-5-5
Cost: $0.0046 USD, 1 call(s), 21.3s
Diff: 18135 bytes, 12 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Refuses colliding repo slugs on create and fork; a bug fix with no user-facing capability added.
Dropped: 0
Body-Sig: 5c041fda5875f7f1

## Findings

### c0c5bfbf.1 [medium] packages/cli/src/commands/repo-create-delete.ts:225
Anchor: in-diff
Claim: The new `await assertNoRepoSlugCollision(name);` call in registerNewRepo is not exercised by any test: every test mock of listRepositories returns [], so removing this call would leave all tests green and a colliding `shop-test` beside `shop:test` would be registered again.
Class: missing-control-test
Resolution: fixed fcb73866345d9b175849daa174f602cf3ed5bc49 | d778be9d 2026-12-07T02:10:57Z

### c0c5bfbf.2 [medium] packages/cli/src/commands/repo-fork.ts:444
Anchor: in-diff
Claim: The new assertNoSlugCollision call in handleForkAction has no test that reaches it with a colliding list; the only fork test mocks listRepositories as [], so deleting the check would not fail any test.
Class: missing-control-test
Resolution: fixed fcb73866345d9b175849daa174f602cf3ed5bc49 | d778be9d 2026-12-07T02:10:57Z
