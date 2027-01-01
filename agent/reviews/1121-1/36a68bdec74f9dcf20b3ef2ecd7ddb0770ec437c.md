# Review 36a68bde: chore(plans): the advisory watch is registered and promoted

Commit: 36a68bdec74f9dcf20b3ef2ecd7ddb0770ec437c
Repo: console
Branch: 1121-1
Parent: 0a05a1bc3ef2c4dee02582b194dbf95bf255d8aa
Patch-Id: 4d11a4e3d97ab7f700b16eef10525afe9c8dcab3
Reviewed-At: 2026-12-23T22:29:55Z
Model: claude-haiku-5-5
Cost: $0.0038 USD, 1 call(s), 14.6s
Diff: 33034 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=docs why=Docs-only plan registration and census counts; no user-facing change, no code or workflow touched.
Dropped: 0
Body-Sig: 6fe37e51339ab976

## Findings

### 36a68bde.1 [low] agent/plans/PLAN-advisory-watch.md:137
Anchor: in-diff
Claim: Phase 1 carries two conflicting wire lines: line 135 says 'Wire: none' (live on merge) and line 137 says 'Wire: AW1 deploys with the account Worker', so a reader cannot tell whether the phase needs a deploy.
Class: other
Resolution: fixed 480b404d02c3844d93627aac3b113a279693b859 | d778be9d 2026-12-23T22:45:54Z
