# Review fc8a233c: fix(testrun): the self-hosted stack takes VM 12, keeps its own home and leaves no volume behind

Commit: fc8a233cac3e51bbdfe5ab351a9ddbfd63ec6f2e
Repo: console
Branch: 1121-1
Parent: 6463081ae321073c8dfd4c2832e062f984537e99
Patch-Id: 6ee4399bfd1f3a2e280c3e9ae40c5d70bfc5dd4e
Reviewed-At: 2026-12-23T03:26:06Z
Model: claude-haiku-5-5
Cost: $0.0095 USD, 1 call(s), 61.0s
Diff: 23237 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Local test stack only; the commit message says no release note and nothing user-facing changes.
Dropped: 0
Body-Sig: 0edb1140a6dd03ad

## Findings

### fc8a233c.1 [medium] .ci/rediacc_ci/testrun/onprem_stack.py:881
Anchor: in-diff
Claim: The new fleet() drops the old isinstance(vm.get("id"), int) guard, so a bridge or worker entry with no integer id is accepted; start_absent_vms then reads vm["id"] and can raise KeyError or record a None id, although the docstring says an unnamed fleet is refused.
Class: other
Resolution: open

### fc8a233c.2 [low] .ci/rediacc_ci/testrun/onprem_stack.py:101
Anchor: in-diff
Claim: The Options.vm comment says VM 11 is picked only when 12 is absent, but when 11 is running and 12 is absent the code picks 12 and then refuses it, so the comment misdescribes the default.
Class: doc-contradicts-code
Resolution: open

### fc8a233c.3 [low] .ci/rediacc_ci/testrun/onprem_stack.py:953
Anchor: in-diff
Claim: cli_env sets HOME to layout.cli_home but only creates daemon_home, so the new HOME directory may not exist when rdc writes an SSH alias under it; the tests use a fake runtime and cannot show whether rdc creates it.
Class: other
Resolution: open
