# Review f1202fd4: feat(ai): Claude Opus 5.6 and Claude Sonnet 5.6 can be chosen, and the gateway presets no longer suggest a retired model

Commit: f1202fd4cd9de2d9dabf64de10cdba1d9bf2520c
Repo: console
Branch: 1121-1
Parent: dafefbb45fdcd55a0a375457fb71c626e38a5fdb
Patch-Id: d26e886d2ac6cb7cf04b94204555cdbaabedf21c
Reviewed-At: 2026-12-23T01:25:50Z
Model: claude-haiku-5-5
Cost: $0.0025 USD, 1 call(s), 13.7s
Diff: 4675 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=minor kind=bug,feature why=Adds Opus 5.6 and Sonnet 5.6 as choosable Anthropic models (feature) and replaces the retired Sonnet 4.5 gateway suggestion for OpenRouter and Vercel AI Gateway (bug fix).
Dropped: 0
Body-Sig: 1c466969541a7d2b

## Findings

### f1202fd4.1 [low] packages/shared/src/ai/models.ts:56
Anchor: in-diff
Claim: The commit message says the built-in Anthropic list 'starts with the two new models', but CLAUDE_MODELS starts with the existing 'claude-fable-5-2' (line 57), and Opus 5.6 is second, Sonnet 5.6 fourth.
Class: doc-contradicts-code
Resolution: open
