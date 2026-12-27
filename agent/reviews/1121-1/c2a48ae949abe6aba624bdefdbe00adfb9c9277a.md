# Review c2a48ae9: fix(i18n): the pt plan-redeem user dimension says Utilizadores, and the www hash manifest drops the deleted purchase-page keys

Commit: c2a48ae949abe6aba624bdefdbe00adfb9c9277a
Repo: console
Branch: 1121-1
Parent: 40cf89e74a3dbbe12be597388862d13842c8f75d
Patch-Id: b68b0d4a7055cb2cfb3f1ff29d073b6f8f999701
Reviewed-At: 2026-12-03T05:21:39Z
Model: claude-haiku-5-5
Cost: $0.0077 USD, 1 call(s), 19.9s
Diff: 56107 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=User-visible pt CLI plan-redeem dimension label wording corrected; www manifest is regenerated data.
Dropped: 0
Body-Sig: 9d15402c62e9cd8c

## Findings

### c2a48ae9.1 [low] packages/www/src/i18n/translations/.translation-hashes.json:5
Anchor: in-diff
Claim: keyCount rises from 5976 to 5977, but the diff removes 190 key entries and adds no net new keys (the other moved lines are the same keys re-sorted), so the count looks inconsistent with the entries; the checker may not read keyCount, so this is unverified.
Class: other
Resolution: not-a-bug | The count equals the number of entries. (git show c2a48ae9:.translation-hashes.json: keyCount 5977 and 5977 entries; scripts/gen/generate-translation-hashes.ts:198 keyCount = Object.keys(hashes).length) | d778be9d 2026-12-27T21:52:37Z
