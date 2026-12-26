# Review 04ebdd69: feat(gates): pricing consistency judges floating-licence ranges, machine semantics and locale docs digits

Commit: 04ebdd69a4cb7c52d11ad990dc3fe6f50c6ffbd2
Repo: console
Branch: 1121-1
Parent: 321180b06c5310064ea17cb7226cad70d655a91f
Patch-Id: ebf427ecd438bf46a516d0337af51c541b12d6ec
Reviewed-At: 2026-12-04T10:33:43Z
Model: claude-haiku-5-5
Cost: $0.0089 USD, 1 call(s), 44.3s
Diff: 26872 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Internal CI gate change only; Release-Note none, no user-facing behaviour.
Dropped: 0
Body-Sig: a072be3fc1399ef0

## Findings

### 04ebdd69.1 [medium] scripts/gates/check-pricing-consistency.ts:493
Anchor: in-diff
Claim: The checkLocaleDocDigits doc comment says a translation "never carries a digit that can drift", but the code only flags numbers of 20 or more (distinctivePlanLimitNumbers filters n >= 20), so small plan-limit digits such as 1 or 5 pass in locale prose.
Class: doc-contradicts-code
Resolution: fixed ab466e3199f89e0bfc3d645186c8a72fd373f69f | d778be9d 2026-12-04T13:15:35Z

### 04ebdd69.2 [medium] scripts/gates/check-pricing-consistency.ts:341
Anchor: in-diff
Claim: checkLocales compares only the digits of a locale floating-licence cell against licenceCell(code) digits, so for PROFESSIONAL ("1 to 5") a bare locale cell "15" or "5 to 1" yields the same digit string "15" and passes, not the range the commit says is judged.
Class: other
Resolution: fixed ab466e3199f89e0bfc3d645186c8a72fd373f69f | d778be9d 2026-12-04T13:15:35Z
