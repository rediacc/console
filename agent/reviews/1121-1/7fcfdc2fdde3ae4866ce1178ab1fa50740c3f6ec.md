# Review 7fcfdc2f: fix(lint): no-d1-transaction no longer fires on the browser bundle (IndexedDB)

Commit: 7fcfdc2fdde3ae4866ce1178ab1fa50740c3f6ec
Repo: console
Branch: 1121-1
Parent: b8f03b1771dbac6a4ce1b6fad5b6e1358ca59d83
Patch-Id: f1e3b73b742febda983836ff2a2670e67e690617
Reviewed-At: 2026-12-11T13:35:40Z
Model: claude-haiku-5-5
Cost: $0.0022 USD, 1 call(s), 13.8s
Diff: 3426 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Lint-rule false-positive fix with no user-facing or release-noted change.
Dropped: 0
Body-Sig: 466a5dbbc22b11fd

## Findings

### 7fcfdc2f.1 [medium] biome.json:134
Anchor: in-diff
Claim: The new exclusion `!**/private/account/web/**` silences no-d1-transaction across the whole web subtree, not just the IndexedDB call; a real D1 `transaction()` added under private/account/web/** will now go unflagged, and the liveness check only proves silence for one IndexedDB specimen.
Class: other
Resolution: not-a-bug | biome.json:134 excludes private/account/web/** only: that tree is the Vite browser bundle (index.html, vite.config.ts, src, public) with no D1Database, env.DB or drizzle reference; the Worker under private/account/src/** keeps the rule and its positive control | d778be9d 2026-12-11T14:19:27Z
