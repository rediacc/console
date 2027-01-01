# Review 243d61ec: fix(cli): the preview help names the servers the CLI connects to

Commit: 243d61ec8e57be8baaf8c3ec0fc6bab838cf31b7
Repo: console
Branch: 1121-1
Parent: 36fb9da2366b48242a64625149bfb224619b9e21
Patch-Id: 80fed2a1b1a236eefb614692e583b314db25721a
Reviewed-At: 2026-12-20T03:42:48Z
Model: claude-haiku-5-5
Cost: $0.0040 USD, 1 call(s), 10.1s
Diff: 29873 bytes, 14 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=docs why=User-visible CLI help wording changed in 12 locales; no behaviour change.
Dropped: 0
Body-Sig: b05233d94732a13d

## Findings

### 243d61ec.1 [low] packages/cli/src/i18n/locales/en/cli.json:2661
Anchor: in-diff
Claim: The commit message says check:cli-examples passes only with the three generated contract files carrying the new English, and that the lead regenerates them; this commit does not touch packages/shared/src/cli-contract/data/, so at this commit the contract still carries the old 'rdc touches' wording and that gate stays failing until the regeneration lands.
Class: other
Resolution: not-a-bug | the landing generate step regenerated the contract right after this commit, in e62dcae7be (chore(land): regenerate cli-contract, command-cards after lease batch agent-a187c767e3aa55a06), so the three contract files carry the new English on the branch | d778be9d 2026-12-20T03:46:53Z
