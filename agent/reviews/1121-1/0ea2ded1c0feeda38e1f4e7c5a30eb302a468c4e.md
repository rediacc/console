# Review 0ea2ded1: fix(shared): derive the babysitter subject key from the CEK's HKDF companion

Commit: 0ea2ded1c0feeda38e1f4e7c5a30eb302a468c4e
Repo: console
Branch: 1121-1
Parent: f83754e5e5fcdd7814746e6c1532442c3f5fd622
Patch-Id: f9afe9172145170828754bf557f81045a7f3cc1f
Reviewed-At: 2026-12-01T21:15:36Z
Model: claude-haiku-5-5
Cost: $0.0020 USD, 1 call(s), 13.4s
Diff: 2712 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal key-derivation fix for an unreleased babysitter runner; no user-facing release note.
Dropped: 0
Body-Sig: 9202d581249c7c3b

## Findings

### 0ea2ded1.1 [low] packages/shared/src/findings/babysit.ts:59
Anchor: in-diff
Claim: The doc comment on deriveSubjectKey says the key is derived from the raw CEK, but after this change the HKDF base is the non-extractable cekIkmKey companion for CryptoKey inputs, so the comment is now wrong.
Class: doc-contradicts-code
Resolution: open

### 0ea2ded1.2 [medium] packages/shared/src/findings/babysit.ts:64
Anchor: in-diff
Claim: For a CryptoKey CEK, deriveSubjectKey now feeds cekIkmKey output instead of the exported CEK bytes, which changes every subject_hash for the same org; the diff adds no test pinning the new derived key or hash, so a future regression of this derivation would not be caught by this commit.
Class: missing-control-test
Resolution: not-a-bug | packages/shared/src/findings/__tests__/babysit.test.ts:91 already resolved at HEAD (fixed): packages/shared/src/findings/__tests__/babysit.test.ts:91-98 (pinned hash, and the same hash from raw bytes an | d778be9d 2026-12-05T09:15:59Z
