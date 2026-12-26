# Review 3d73d10d: fix(gates): scope the Italian same-as-English values to the Italian locale

Commit: 3d73d10db746d437bc0bfd4ce1e7ac1faf0bc8db
Repo: console
Branch: 1121-1
Parent: 29714083ea95ceabacca2896240827faedd0cc3c
Patch-Id: ca8ed3391d8de9e06b5d08387dce6ca7f5d1a789
Reviewed-At: 2026-12-06T05:27:54Z
Model: claude-haiku-5-5
Cost: $0.0023 USD, 1 call(s), 13.1s
Diff: 5336 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal CI gate scoping fix in scripts; no user-facing change.
Dropped: 0
Body-Sig: 982fe869ef1c0185

## Findings

### 3d73d10d.1 [medium] scripts/data/source-rules.ts:644
Anchor: in-diff
Claim: The new unknown-locale guard (throws when localeUntranslatedPatterns names a code outside NON_ENGLISH_LOCALES) and the per-locale scoping of the it no-untranslated-values rule have no committed test; the commit says the probe was deliberately not committed, so a regression that drops the scoped rule or the throw would pass every check.
Class: missing-control-test
Resolution: fixed 5c45aecafa5104d029b2b9f01216e7fee0c9d211 | d778be9d 2026-12-06T11:37:41Z
