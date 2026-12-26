# Review e9ac3da7: docs(commands): an unfinished prerequisite plan of a proven box becomes the next work

Commit: e9ac3da74b1c6ed53b1be87e775f1dcd37fddb06
Repo: console
Branch: 1121-1
Parent: 29ee36f59d94533412ff186a727ff6581f235e23
Patch-Id: 703ea487bbe5489ca8f0638b4d026aa5d4189543
Reviewed-At: 2026-12-22T04:45:23Z
Model: claude-haiku-5-5
Cost: $0.0054 USD, 1 call(s), 23.8s
Diff: 18433 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=docs why=Agent command text only; no user-facing or code change.
Dropped: 0
Body-Sig: a916a86d7191d16e

## Findings

### e9ac3da7.1 [low] .claude/commands/writers-now.md:85
Anchor: in-diff
Claim: The new sentence says a held box with proven work makes its unfinished prerequisite plan the round's work and that it is never parked behind a waiver, but the sentence just before it still says a prerequisite outside the round skips held boxes unless they carry DEPS-WAIVED, so an agent reading the paragraph cannot tell which rule applies when the prerequisite is outside the round.
Class: doc-contradicts-code
Resolution: open

### e9ac3da7.2 [low] .claude/commands/afk.md:31
Anchor: in-diff
Claim: The proof cycle line now reads `--at <sha>` with no sentence saying where the sha comes from (the landed commit or the proof tree head), so an agent that copies the line literally has no source for the placeholder.
Class: other
Resolution: open
