# Review e9bf8fcf: feat(shared): add identity plan flags and identityFeaturesFor

Commit: e9bf8fcf2d7313becca688edaa203d3800cc34bd
Repo: console
Branch: 1121-1
Parent: 249d7be06ed09cf1b42bed7015cfb64207ebdf58
Patch-Id: 3c662ef7fb45773e157ad3ef783b637999c7d3f4
Reviewed-At: 2026-12-03T10:07:17Z
Model: claude-haiku-5-5
Cost: $0.0026 USD, 1 call(s), 11.2s
Diff: 9159 bytes, 5 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=feature why=Adds shared plan flags and helpers only; release note says no user-facing surface yet.
Dropped: 0
Body-Sig: 17db8403ef10d958

## Findings

### e9bf8fcf.1 [medium] packages/shared/src/auth/identity-providers.ts:34
Anchor: in-diff
Claim: The doc comment says a non-empty identityFeaturesLostOnChange result 'refuses a plan change with 409 SSO_CONFIGURED_DOWNGRADE', but this function only filters a list and refuses nothing; the refusal is owed to upgrade.service.ts per the commit message, so the comment describes behaviour this commit does not provide.
Class: doc-contradicts-code
Resolution: fixed 72e18e4d7bb8e75fa91debe0e46899126f54962b | d778be9d 2026-12-05T11:35:44Z
