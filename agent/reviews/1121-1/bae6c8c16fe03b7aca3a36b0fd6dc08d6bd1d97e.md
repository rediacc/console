# Review bae6c8c1: fix: clear every check:ci-source-rules finding

Commit: bae6c8c16fe03b7aca3a36b0fd6dc08d6bd1d97e
Repo: console
Branch: 1121-1
Parent: 425fa3c2bf3a8c5a1dd30a4590f72c7f6f202168
Patch-Id: aff90342fd20153fae06e26abf044f7324a44a9b
Reviewed-At: 2026-12-05T09:32:48Z
Model: claude-haiku-5-5
Cost: $0.0048 USD, 1 call(s), 20.2s
Diff: 26034 bytes, 19 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=docs,ci why=User-facing partner-directory SEO title and description copy changes across 12 locales, plus a CI source-rule allowlist fix; no code behaviour change.
Dropped: 0
Body-Sig: ef253aad8eb25cac

## Findings

### bae6c8c1.1 [low] scripts/data/source-rules.ts:201
Anchor: in-diff
Claim: The new exact-match entry '^VS Code$' exempts that string from the account-web identical-to-English check; this is a widened allowlist in a translation gate, not a security guard, so S9 is not applied, and the commit adds no test that the gate still refuses other untranslated strings.
Class: other
Resolution: open
