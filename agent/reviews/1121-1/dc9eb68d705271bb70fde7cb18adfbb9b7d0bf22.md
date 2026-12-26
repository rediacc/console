# Review dc9eb68d: fix(worklist): --lease takes over a holder the Stop hook reads as not live

Commit: dc9eb68d705271bb70fde7cb18adfbb9b7d0bf22
Repo: console
Branch: 1121-1
Parent: 705ec250ebe82c93519ad80b8fb63f5184403d35
Patch-Id: 9b0fc8ae88f688e57449a5a09a75a3f23db059a3
Reviewed-At: 2026-12-10T02:35:57Z
Model: claude-haiku-5-5
Cost: $0.0061 USD, 1 call(s), 44.7s
Diff: 6647 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Agent hook lease-takeover fix only; Release-Note none, no user-facing change.
Dropped: 0
Body-Sig: 207d4e0c2ad6cc3e

## Findings

### dc9eb68d.1 [medium] .claude/hooks/stop/wl_cli.py:3113
Anchor: in-diff
Claim: When the harness snapshot still lists the holder as running and the roster reads it as leased_dead, the new branch returns "" without requiring --replace and without recording replaced:<old>, so a lease is granted over a worker the existing double-lease guard would refuse, on the strength of the transcript reading alone.
Class: other
Resolution: open

### dc9eb68d.2 [medium] .claude/hooks/stop/wl_cli.py:3070
Anchor: in-diff
Claim: The except branch of _roster_reads_dead returns False (refuse) for any failure, but no test exercises it, so a broken roster read or missing module that silently disables the takeover would go unnoticed.
Class: missing-control-test
Resolution: open

### dc9eb68d.3 [low] .claude/rediacc_hooks/tests/test_wl_lease_takeover.py:3
Anchor: in-diff
Claim: The docstring says each case differs from its control by one planted fact (the transcript's last record), but the takeover case (age_min=30) and its control (age_min=0) also differ in lease age.
Class: doc-contradicts-code
Resolution: open
