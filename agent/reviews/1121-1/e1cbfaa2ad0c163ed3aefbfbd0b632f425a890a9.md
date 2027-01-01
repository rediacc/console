# Review e1cbfaa2: fix(www): billing-period and FAQ anchor links decode safely and have behavioural tests

Commit: e1cbfaa2ad0c163ed3aefbfbd0b632f425a890a9
Repo: console
Branch: 1121-1
Parent: 7a97a3a52e8689296fe17d34240210688b7f8fe6
Patch-Id: 7303201ce85d415ddb8ecb2d2db686a969de5801
Reviewed-At: 2026-12-18T19:11:03Z
Model: claude-haiku-5-5
Cost: $0.0042 USD, 1 call(s), 19.8s
Diff: 12535 bytes, 5 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Hardens malformed-hash decoding that threw in the billing toggle and FAQ handlers; no new capability.
Dropped: 0
Body-Sig: 177436ebfa6f2be1

## Findings

### e1cbfaa2.1 [medium] packages/www/src/components/pricing/__tests__/free-professional-apply.test.ts:98
Anchor: in-diff
Claim: The test double's closest() ignores its selector argument, and the old '[data-billing-period]' grep was removed, so no test fails if the 'a[data-billing-period]' selector in anchor-links.ts is changed or broken.
Class: missing-control-test
Resolution: open

### e1cbfaa2.2 [low] packages/www/src/components/BillingToggle.astro:97
Anchor: in-diff
Claim: 'document as never' disables type checking for the whole wireBillingLinks call, so a future signature mismatch between the Astro script and the helper will not be caught by the compiler.
Class: other
Resolution: open
