# Review 4feabac7: feat(enterprise): bao_copy copies the release project by the bao map and the admin project to admin/

Commit: 4feabac779f31cc68fd6dcdb5a82aee434afa8f8
Repo: console
Branch: 1121-1
Parent: 7065f1708fc49f681baced315e61ce527bca2f3c
Patch-Id: b17b67987b816ecdfc4f030afa920c003235abee
Reviewed-At: 2026-12-10T10:41:20Z
Model: claude-haiku-5-5
Cost: $0.0053 USD, 1 call(s), 28.4s
Diff: 16585 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=minor kind=feature why=Adds --target map/admin to bao_copy, a new CLI capability for internal secret-store tooling.
Dropped: 0
Body-Sig: dcecf36cc36207d6

## Findings

### 4feabac7.1 [medium] .ci/rediacc_ci/enterprise/bao_copy.py:239
Anchor: in-diff
Claim: If the bao map places two Bitwarden names at the same OpenBao path, both are written in order, the read-back then compares the first name against the second's value and raises 'read-back mismatch' after the writes have already happened, so the run fails with a misleading error and the store is left holding one name's value.
Class: other
Resolution: open

### 4feabac7.2 [low] .ci/rediacc_ci/enterprise/bao_copy.py:205
Anchor: in-diff
Claim: The duplicate-key refusal only tracks names in `picked` and `result.paths`, so a key repeated under the parked, unmapped or empty branch is not refused: it is counted twice in the parked count or listed twice in the unmapped line, although the message promises every duplicate is refused.
Class: other
Resolution: open

### 4feabac7.3 [low] .ci/rediacc_ci/tests/enterprise/test_bao_copy.py:193
Anchor: in-diff
Claim: The admin target is only tested by calling copy_paths with admin_path_of directly; nothing checks that `main --target admin` lists under the admin token (rows(True)) or wires bao(), so a routing regression in main would pass the suite.
Class: missing-control-test
Resolution: open
