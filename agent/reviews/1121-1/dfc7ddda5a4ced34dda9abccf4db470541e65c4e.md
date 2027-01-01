# Review dfc7ddda: fix(hooks): writers-now nudges stay silent in sub-agents and lease trees

Commit: dfc7ddda5a4ced34dda9abccf4db470541e65c4e
Repo: console
Branch: 1121-1
Parent: f482a6fbadc095e627c2ec7e7e235628d8a0e10e
Patch-Id: 0be9ddaf937a55b2f2a8eb931f3708afd191c5eb
Reviewed-At: 2026-12-07T21:50:49Z
Model: claude-haiku-5-5
Cost: $0.0021 USD, 1 call(s), 11.2s
Diff: 4847 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal hook fix (Release-Note: none); it only silences nudges in sub-agents and lease trees.
Dropped: 0
Body-Sig: c721977e0f030a54

## Findings

### dfc7ddda.1 [low] .claude/hooks/post-bash/writers_now_note.py:82
Anchor: in-diff
Claim: The note_for docstring lists the conditions that return "" (no due round or refill, effort off, recent note) but omits the new sub-agent and lease-tree silence added at line 84, so the documented contract is incomplete.
Class: doc-contradicts-code
Resolution: fixed 3231f559e6d2e0fdba8858450540daeb4737001a | d778be9d 2026-12-08T00:18:16Z
