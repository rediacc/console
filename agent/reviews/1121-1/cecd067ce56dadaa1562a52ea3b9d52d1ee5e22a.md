# Review cecd067c: fix(hooks): the by-hand schedred freshness read opens the store project_start names, and the path-resolution gate catches a root derived from __file__

Commit: cecd067ce56dadaa1562a52ea3b9d52d1ee5e22a
Repo: console
Branch: 1121-1
Parent: b771661fb21fd47ca8dd8d3c407a0ddc6f6457fe
Patch-Id: 7c85f779a6f0bf4de588dc71383662412156eda5
Reviewed-At: 2026-12-05T08:36:15Z
Model: claude-haiku-5-5
Cost: $0.0077 USD, 1 call(s), 43.8s
Diff: 23573 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug,ci why=Hook-internal freshness read and a dev gate; Release-Note is none and no user-facing CLI or product behaviour changes.
Dropped: 0
Body-Sig: ff87043787d135bf

## Findings

### cecd067c.1 [medium] .claude/hooks/stop/wl_schedred.py:1419
Anchor: in-diff
Claim: The new _main docstring says the read covers the repo project_start() names, with fallback 'the repo this file sits in', but this same commit's gate comment says project_start()'s ladder ENDS at cwd, so the no-env fallback is cwd, not the hook file's repo.
Class: doc-contradicts-code
Resolution: open

### cecd067c.2 [medium] scripts/gates/check-worklist-path-resolution.ts:122
Anchor: in-diff
Claim: The parameter exemption still runs for any name not assigned directly from __file__: `base = Path(__file__)...; root = base; worklist_for(root)` with `def other(root)` in the file is accepted, so the same __file__-derived root the commit targets passes the gate.
Class: other
Resolution: open

### cecd067c.3 [low] scripts/gates/check-worklist-path-resolution.ts:89
Anchor: in-diff
Claim: The JSDoc describing the 'provably holds project_start's output' rule now sits above derivedFromFile, while the rule it describes is implemented by boundFromProjectStart (line 94), so the comment is attached to the wrong function.
Class: doc-contradicts-code
Resolution: open

### cecd067c.4 [low] scripts/gates/check-worklist-path-resolution.ts:91
Anchor: in-diff
Claim: derivedFromFile is file-wide and matches any line where the identifier is assigned or keyword-passed with __file__ on the same line, so a correctly project_start-bound `root` in a file that also has `root = ...__file__` elsewhere is reported as a false positive.
Class: other
Resolution: open
