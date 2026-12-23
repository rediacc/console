# Review e8ede0ae: feat(ci): the client bundle budget measures the pricing page, inline scripts included

Commit: e8ede0ae5f8b8494b1bfd4fdbe6ff977ad85670e
Repo: console
Branch: 1121-1
Parent: dfd842355ec5758d42d28ad35f00de6ddb202186
Patch-Id: 9acdc8dda2a157f0c6a17309850d7805cd736b4a
Reviewed-At: 2026-12-23T01:24:04Z
Model: claude-haiku-5-5
Cost: $0.0059 USD, 1 call(s), 34.4s
Diff: 16413 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Build-gate change only; the commit declares Release-Note: none.
Dropped: 0
Body-Sig: b3b6c5fcc6c518cf

## Findings

### e8ede0ae.1 [medium] scripts/gates/check-client-bundle-budget.ts:288
Anchor: in-diff
Claim: inlineScriptBytes skips any inline script whose type is not exactly module, text/javascript or application/javascript (case-sensitive), so an inline <script type="text/ecmascript"> or type="text/JavaScript" runs in the browser but is never charged to the pricing ceiling, and the gate still exits 0.
Class: other
Resolution: fixed 90f68a7a37491a650c08fc045fcc6a5952c53ff7 | d778be9d 2026-12-23T01:28:47Z

### e8ede0ae.2 [low] scripts/gates/check-client-bundle-budget.ts:288
Anchor: in-diff
Claim: The test /\bsrc\s*=/ also matches a data-src attribute (the hyphen is a word boundary), so an inline script carrying data-src="..." is treated as external and its body is left out of inlineBytes.
Class: other
Resolution: fixed 90f68a7a37491a650c08fc045fcc6a5952c53ff7 | d778be9d 2026-12-23T01:28:48Z
