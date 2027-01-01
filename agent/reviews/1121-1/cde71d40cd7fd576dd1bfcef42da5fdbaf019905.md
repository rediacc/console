# Review cde71d40: fix(unattended): name the CEK generation a held question card is sealed under

Commit: cde71d40cd7fd576dd1bfcef42da5fdbaf019905
Repo: private/account
Branch: 1121-1
Parent: 45164d8e0b1ddb048a73635259f5d40897d27638
Patch-Id: 5e81045e0435d60763168976d5b08b6f5fd2efd7
Reviewed-At: 2026-12-01T22:34:14Z
Model: claude-haiku-5-5
Cost: $0.0018 USD, 1 call(s), 10.3s
Diff: 3087 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Adds a cekGeneration field to the held-target response and a 404 for orgs without a config store; a bug fix to an API route, with no user-facing feature.
Dropped: 0
Body-Sig: a748dc28e8ed8418

## Findings

### cde71d40.1 [medium] src/routes/unattended.ts:451
Anchor: in-diff
Claim: The new branch that throws a 404 when getStoreForOrg returns no store has no test; the only test added covers the store-present path (cekGeneration: 1), so a regression that drops the guard or returns a null generation would still pass.
Class: missing-control-test
Resolution: fixed 7bb60b18dc543bf4636e5f768fc337e1da559a11 | d778be9d 2026-12-05T09:29:18Z
