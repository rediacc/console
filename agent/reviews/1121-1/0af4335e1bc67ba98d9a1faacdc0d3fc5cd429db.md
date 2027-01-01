# Review 0af4335e: feat(lookup): a sample file that is too long or cannot be read is named without its text

Commit: 0af4335e1bc67ba98d9a1faacdc0d3fc5cd429db
Repo: private/account
Branch: 1121-1
Parent: 4a591ca42fae053291736415be7ab88376293f0f
Patch-Id: 194258b71a285557f74acd8f1e8e6ea70565773b
Reviewed-At: 2026-12-28T06:23:30Z
Model: claude-haiku-5-5
Cost: $0.0035 USD, 1 call(s), 21.4s
Diff: 9252 bytes, 5 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=feature why=Internal response-shape change for a feature not on offer yet; no user-facing release.
Dropped: 0
Body-Sig: 520cbb8f608d596b

## Findings

### 0af4335e.1 [low] src/services/app-lookup/sample.ts:47
Anchor: in-diff
Claim: When the compose text is too long or unreadable but its beside settings text was read, the ternary returns { file } and silently discards the settings, so a readable example is dropped with no sign of it.
Class: other
Resolution: open

### 0af4335e.2 [low] tests/unit/app-lookup-sample.test.ts:69
Anchor: in-diff
Claim: The renamed test covers only the oversized-text case; no test covers a file that cannot be read from the commit (textAt returns undefined), which the commit message also claims is named without its text.
Class: missing-control-test
Resolution: open
