# Review e7fddc79: fix(ci-runner): the lease stamp rewrite matches a JSON-escaped checkout path and only at a path boundary

Commit: e7fddc79abde263ceefdaf6303c034badcf91ab2
Repo: console
Branch: 1121-1
Parent: 57f5a018a6715851444540a5de755741eefd4499
Patch-Id: 465d6aa4b03cd7ff59f014d8142436fb01a31811
Reviewed-At: 2026-12-03T05:00:17Z
Model: claude-haiku-5-5
Cost: $0.0045 USD, 1 call(s), 30.7s
Diff: 7189 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal ci-runner agent tooling fix; the commit states Release-Note: none.
Dropped: 0
Body-Sig: d0d12bdb8eea6644

## Findings

### e7fddc79.1 [medium] scripts/ci-runner/lease-seed.ts:157
Anchor: in-diff
Claim: The tsbuildinfo branch still splits on the unescaped `"${prefixLive}/` text, so a checkout path containing a backslash or double quote is not rewritten in .tsbuildinfo files, even though the doc comment at line 125 says the main checkout's prefix is rewritten to the lease's; the result is a stale entry that only misses.
Class: other
Resolution: fixed 637d7a6608951267748828cc5c7be8660d0d4e47 | d778be9d 2026-12-03T11:08:43Z

### e7fddc79.2 [medium] scripts/ci-runner/__tests__/lease-seed.test.ts:1
Anchor: in-diff
Claim: The new test file is not run by check:ci-runner-selftest or any other gate in this commit, so a regression in rewriteDirPrefix cannot fail CI until a later commit wires it in.
Class: missing-control-test
Resolution: fixed 637d7a6608951267748828cc5c7be8660d0d4e47 | d778be9d 2026-12-03T11:08:43Z

### e7fddc79.3 [low] scripts/ci-runner/__tests__/lease-seed.test.ts:31
Anchor: in-diff
Claim: The 'control' check tests an inline copy of the old split-and-join and never calls rewriteDirPrefix, so it still passes if rewriteDirPrefix regresses; only the assertion at line 29 exercises the shipped code.
Class: missing-control-test
Resolution: fixed 637d7a6608951267748828cc5c7be8660d0d4e47 | d778be9d 2026-12-03T11:08:43Z
