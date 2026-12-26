# Review aa6eed1c: test(www): the disaster-recovery final CTA is asserted to open the account page with its tracking

Commit: aa6eed1c6ddc025ed3ff6f3e29b45bb37dfe7bc1
Repo: console
Branch: 1121-1
Parent: 018e8280e507d6769a9b1972a9da3a7d4c78419c
Patch-Id: 73ab0f78dceaf9b4bb98422517afa0d49bf5f480
Reviewed-At: 2026-12-03T11:10:47Z
Model: claude-haiku-5-5
Cost: $0.0037 USD, 1 call(s), 15.8s
Diff: 2509 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Test-only change with no user-facing behaviour; it guards a review-found regression in CTA tracking.
Dropped: 0
Body-Sig: 41e87c3770ccd3b3

## Findings

### aa6eed1c.1 [low] packages/www/src/pages/__tests__/disaster-recovery-cta.test.ts:16
Anchor: in-diff
Claim: If the CTA section has no closing '</section>' after the action row, indexOf returns -1 and slice(row, -1) silently returns the rest of the file minus its last character, so the ordering and scheduler checks run on text beyond the CTA row instead of failing.
Class: other
Resolution: open
