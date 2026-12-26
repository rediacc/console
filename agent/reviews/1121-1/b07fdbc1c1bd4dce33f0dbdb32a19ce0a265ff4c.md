# Review b07fdbc1: feat(hooks): a blocked note names a reason that can be checked again, and one script lists the hand-run checks

Commit: b07fdbc1c1bd4dce33f0dbdb32a19ce0a265ff4c
Repo: console
Branch: 1121-1
Parent: 82f9726414cb0cbbb1458f72abf2268f9a0a2ff8
Patch-Id: f90355226c14d029bfe892e59c1135c5f7305fe2
Reviewed-At: 2026-12-23T19:06:08Z
Model: claude-haiku-5-5
Cost: $0.0130 USD, 1 call(s), 57.7s
Diff: 91001 bytes, 11 files, truncated: yes
Unreviewed: scripts/dev/drill_facts.py
Verdict: findings
Attempt: 1
Labels: bump=none kind=feature,docs why=Agent tooling only (Release-Note: none): a new fact script, a blocked-note rule and docs, with no user-facing change.
Dropped: 0
Body-Sig: acdd8e4a4f15f87a

## Findings

### b07fdbc1.1 [medium] .claude/hooks/stop/wl_planbox.py:888
Anchor: in-diff
Claim: target_open returns True (open) when proof-tiers.json lacks the `tiers` or `live` key, or the `access` key, so a restructured or empty map releases every target-held note, while a malformed access entry is kept as unknown; the fail direction is inconsistent.
Class: other
Resolution: open

### b07fdbc1.2 [medium] .claude/hooks/stop/wl_planbox.py:925
Anchor: in-diff
Claim: note_row refuses only kind == "text" on blocked, so `--box-note ... blocked` with no --unblocker is accepted and written, which is the uncheckable blocked note the new comment says is ruled out.
Class: doc-contradicts-code
Resolution: open

### b07fdbc1.3 [medium] .ci/rediacc_ci/tests/test_dev_drill_facts.py:437
Anchor: in-diff
Claim: The write-nothing control exempts any audited write whose path ends in /claude-worklist, so a write by drill_facts.py into any such directory passes the test.
Class: missing-control-test
Resolution: open

### b07fdbc1.4 [low] .claude/hooks/stop/wl_planbox.py:874
Anchor: in-diff
Claim: The target_open docstring says True only when the target has no access entry, but the code also returns True when the tiers or live or access key is absent.
Class: doc-contradicts-code
Resolution: open

### b07fdbc1.5 [low] .ci/rediacc_ci/tests/test_dev_drill_facts.py:63
Anchor: in-diff
Claim: test_the_committed_access_entries_are_complete asserts every committed target is open, so a legitimate operator closing a target in proof-tiers.json makes this test fail.
Class: other
Resolution: open
