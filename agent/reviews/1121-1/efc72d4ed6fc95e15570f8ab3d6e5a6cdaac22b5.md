# Review efc72d4e: feat(ai): tool results reach the model as a budgeted view with a stored handle and a query tool

Commit: efc72d4ed6fc95e15570f8ab3d6e5a6cdaac22b5
Repo: console
Branch: 1121-1
Parent: 1d7ad12cf5f3b334593e368d668af96e7c77fb39
Patch-Id: 8b8cb56ee8f3fff13a61646577b53873f9b0adfc
Reviewed-At: 2026-11-30T04:47:35Z
Model: claude-haiku-5-5
Cost: $0.0178 USD, 1 call(s), 87.0s
Diff: 95589 bytes, 14 files, truncated: yes
Unreviewed: packages/cli/src/services/ai/tools.ts, packages/cli/src/services/serve/__tests__/ai-chat-command-line.test.ts, packages/cli/src/services/serve/ai-chat-tools.ts, packages/cli/src/services/serve/ai-routes.ts, packages/shared/src/cli-contract/wire.ts
Verdict: findings
Attempt: 1
Labels: bump=minor kind=feature why=Adds result_query tool, compact result views and stored handles: a new capability.
Dropped: 0
Body-Sig: 64a90fc21e26e87c

## Findings

### efc72d4e.1 [medium] packages/cli/src/services/ai/result-view.ts:234
Anchor: in-diff
Claim: When even the narrowest table is over budget, the first row is pushed unconditionally (the `lines.length > 0` guard) and cell text is never truncated, so one row with a very long field makes the view exceed the 1500-token budget the commit promises for every view.
Class: other
Resolution: fixed 1ea147454020234e6624acf6b005f4ce69853e22 | d778be9d 2026-11-30T10:36:29Z

### efc72d4e.2 [medium] packages/cli/src/services/ai/tool-results.ts:129
Anchor: in-diff
Claim: The comment says a failed first call is not memoized, but when run() rejects (a thrown tool error), `await first` throws before `this.seen.delete(key)`, so every identical repeat in the same turn rejects with the same stale error instead of retrying.
Class: doc-contradicts-code
Resolution: fixed 1ea147454020234e6624acf6b005f4ce69853e22 | d778be9d 2026-11-30T10:36:29Z

### efc72d4e.3 [medium] packages/cli/src/services/ai/result-store.ts:116
Anchor: in-diff
Claim: touch() resets the handle counter to 0 when a scope was evicted, so after eviction a new result gets handle r1 again; history text still citing the old r1 then reads a different command's output via result_query, contradicting the doc that an evicted handle answers expired.
Class: doc-contradicts-code
Resolution: fixed 1ea147454020234e6624acf6b005f4ce69853e22 | d778be9d 2026-11-30T10:36:29Z

### efc72d4e.4 [medium] packages/cli/src/services/ai/result-query.ts:85
Anchor: in-diff
Claim: compare() parses leading numbers, so date-like text such as modified_human '2026-11-30 03:53:29' compares only by year: sort and gt/lt on such fields give wrong answers (e.g. gt '2026-12-01' matches nothing from 2026).
Class: other
Resolution: fixed 1ea147454020234e6624acf6b005f4ce69853e22 | d778be9d 2026-11-30T10:36:30Z

### efc72d4e.5 [medium] packages/cli/src/services/ai/result-query.ts:180
Anchor: in-diff
Claim: The header says every answer is rendered within the same token budget, but groupCounts returns one line per distinct value with no budget or paging, so groupBy on a near-unique field (e.g. guid over a large stored list) returns an unbounded answer.
Class: doc-contradicts-code
Resolution: fixed 1ea147454020234e6624acf6b005f4ce69853e22 | d778be9d 2026-11-30T10:36:30Z

### efc72d4e.6 [low] packages/cli/src/services/ai/loop.ts:58
Anchor: in-diff
Claim: The new system prompt line 'Run read-only commands without asking first' changes what the model does without confirmation; no test covers it and the commit message does not mention it.
Class: other
Resolution: fixed 1ea147454020234e6624acf6b005f4ce69853e22 | d778be9d 2026-11-30T10:36:30Z
