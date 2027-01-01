# Review fb3ff65b: feat(gates): account style-token gate with a shrink-only baseline (SU8a)

Commit: fb3ff65b3de0cd124f6e441a3bcd7fb57a1dc8bd
Repo: console
Branch: 1121-1
Parent: 126080f2214f2322851fe157ea63095d57c3b056
Patch-Id: 513f55f72b358e4eeda2e92ce1182bb4bd8b43ce
Reviewed-At: 2026-12-11T14:53:20Z
Model: claude-haiku-5-5
Cost: $0.0137 USD, 1 call(s), 60.0s
Diff: 61133 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Internal CI gate and its control harness; no user-facing change.
Dropped: 0
Body-Sig: 9271d35ef60cd429

## Findings

### fb3ff65b.1 [medium] scripts/gates/check-account-style-tokens.ts:420
Anchor: in-diff
Claim: The ACCOUNT_STYLE_TOKENS_BASELINE environment variable replaces the committed shrink-only baseline with any file. Setting it to an empty or padded JSON file makes the gate pass despite new findings, and --write-baseline would then write to that file. This is an environment bypass of the gate.
Class: security
Resolution: fixed 6bf95da3b5baea9fe6dbc8e6f0e90ce6e0a35d7b | d778be9d 2026-12-12T01:16:23Z

### fb3ff65b.2 [low] scripts/gates/check-account-style-tokens.ts:140
Anchor: in-diff
Claim: COLOR_LITERAL also matches 3-to-8-digit hex-looking words after a space or quote, such as `#add` in href="#add" or `#123` in UI copy like "Issue #123", so a legitimate string makes the gate fail with a false color-literal finding.
Class: other
Resolution: fixed 7e3a5d3184e9873ff8d76b510091e1407c996e2a | d778be9d 2026-12-13T13:55:20Z
