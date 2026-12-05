# Review 94fd6334: feat(deploy): account API smoke and emergency mail for a red release smoke

Commit: 94fd63349b3a1d6bf359cfadeabdbcce162efce3
Repo: console
Branch: 1121-1
Parent: b6fed8983650003d5069e28246d5f8487fd0c5f9
Patch-Id: b7c8870b9aa7b2630b29e049ad1e46983ab5c6dd
Reviewed-At: 2026-12-02T11:45:18Z
Model: claude-haiku-5-5
Cost: $0.0112 USD, 1 call(s), 57.2s
Diff: 43051 bytes, 10 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=feature,ci why=Release tooling only (commit says Release-Note none); new smoke and emergency mail code with no user-facing change.
Dropped: 0
Body-Sig: b1a751ee153279a6

## Findings

### 94fd6334.1 [medium] .ci/rediacc_ci/release/emergency_mail.py:294
Anchor: in-diff
Claim: main returns 0 whenever the SES send succeeds, even when notify's ingest post came back non-zero in record['ingest_rc']; a caller that trusts the exit code never learns the release-smoke red was not posted, and the ingest is what owns the recovery mail.
Class: swallowed-error
Resolution: fixed 79f13394d78c32e9d4f67b922efaaf8db20d9a0e | d778be9d 2026-12-05T13:32:48Z

### 94fd6334.2 [medium] .ci/rediacc_ci/tests/test_emergency_mail.py:90
Anchor: in-diff
Claim: test_send_signs_a_v2_post only checks the Credential/scope prefix of the Authorization header, never the Signature value against a reference SigV4 vector, so a wrong canonical request or signing-key derivation would still pass the suite and only fail on the first real send.
Class: missing-control-test
Resolution: fixed 79f13394d78c32e9d4f67b922efaaf8db20d9a0e | d778be9d 2026-12-05T13:32:49Z
