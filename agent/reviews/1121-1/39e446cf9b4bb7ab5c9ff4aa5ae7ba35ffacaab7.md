# Review 39e446cf: fix(cli): the bare GUID of a commit means the commit after a checkout

Commit: 39e446cf9b4bb7ab5c9ff4aa5ae7ba35ffacaab7
Repo: console
Branch: 1121-1
Parent: fad3ac15f0b02708796186ef46831c589f968795
Patch-Id: 5a3f9d30a974b8fcdda20fa9436caed444490839
Reviewed-At: 2026-12-22T22:11:26Z
Model: claude-haiku-5-5
Cost: $0.0116 USD, 1 call(s), 37.5s
Diff: 79198 bytes, 17 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes wrong grand pointer after checkout; user-facing correction of commit ID meaning.
Dropped: 0
Body-Sig: 64fd4a1555661773

## Findings

### 39e446cf.1 [high] packages/cli/src/i18n/locales/en/cli.json:4007
Anchor: in-diff
Claim: The commit message says check:ci-i18n-hashes exits rc=1 until the CLI translation lock is regenerated, and this commit does not regenerate it, so the i18n hash gate fails on this commit as pushed.
Class: other
Resolution: not-a-bug | the checksums were regenerated in the same evening, before any push: commit 2294fc9ba6, packages/cli/src/i18n/locales/.translation-hashes.json:1 | d778be9d 2026-12-22T22:23:48Z

### 39e446cf.2 [medium] packages/cli/src/services/config/config-resources-resolve.ts:91
Anchor: in-diff
Claim: The commit says the stored pointer of any other repository is kept, but grandTagFor lets any grand-by-GUID tag (latest first, else first by name) override the recorded pointer, so a non-commit family whose stored grand is a different non-fork tag is silently re-pointed on the next write; no test covers this case.
Class: doc-contradicts-code
Resolution: fixed 7367e53f25fcaded8161ebb43514af4dbc09283b | d778be9d 2026-12-22T22:52:03Z
