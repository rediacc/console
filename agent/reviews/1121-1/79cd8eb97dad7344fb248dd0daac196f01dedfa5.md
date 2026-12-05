# Review 79cd8eb9: test(web): every context link fills or reports each required field

Commit: 79cd8eb97dad7344fb248dd0daac196f01dedfa5
Repo: private/account
Branch: 1121-1
Parent: 5837dc9b5e4396b99912c09339c57858467507e5
Patch-Id: 68e3617b8bf9e61c6d7ac483635ebddf2f7e7a7a
Reviewed-At: 2026-11-30T09:39:45Z
Model: claude-haiku-5-5
Cost: $0.0064 USD, 1 call(s), 33.5s
Diff: 21004 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Test-only change guarding link defects; no shipped behaviour changes.
Dropped: 0
Body-Sig: 187ee9604ee40f1a

## Findings

### 79cd8eb9.1 [low] web/src/components/console/__tests__/context-links.test.tsx:261
Anchor: in-diff
Claim: sourceFiles skips every directory named __tests__, so a raw commandHref( call in any file under such a directory is never scanned, and the scan also ignores .js/.jsx files and aliased calls such as const h = commandHref; h(...), so the one-caller gate can pass while a raw link exists.
Class: missing-control-test
Resolution: fixed a55ca49bae880b03bb73c3c541f081fa92fe7e4f | d778be9d 2026-12-05T09:32:46Z
