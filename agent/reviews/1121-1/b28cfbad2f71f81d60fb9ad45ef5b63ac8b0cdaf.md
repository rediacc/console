# Review b28cfbad: fix(ci): review resolutions judge only records of commits the branch holds

Commit: b28cfbad2f71f81d60fb9ad45ef5b63ac8b0cdaf
Repo: console
Branch: 1121-1
Parent: d8c25be5b362f919c6412424a762966eac70e84d
Patch-Id: b4de73fabf4db31e46f599ae3ece8220135bfde3
Reviewed-At: 2026-12-09T12:28:55Z
Model: claude-haiku-5-5
Cost: $0.0060 USD, 1 call(s), 32.3s
Diff: 21356 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug,ci why=CI gate change only; no user-facing release behaviour.
Dropped: 0
Body-Sig: 0bf8baf5b8b35f9a

## Findings

### b28cfbad.1 [high] .ci/rediacc_ci/quality/review_resolutions.py:311
Anchor: in-diff
Claim: on_branch reads rec.sha and rec.subject from the record file itself, so a record whose Commit: line is edited to a sha not in the range (or whose title is edited to a subject no branch commit has) is set aside as NOT ON THIS BRANCH and its open high findings stop refusing the gate.
Class: security
Resolution: fixed 5a90de01f1ceeab949a3d9c41a9b0c943f5e593d | d778be9d 2026-12-09T14:11:38Z

### b28cfbad.2 [medium] .ci/rediacc_ci/quality/review_resolutions.py:523
Anchor: in-diff
Claim: vacuous is computed from v.records, which now counts only on-branch records, so a branch with commits whose directory holds only unlanded lease records is refused as vacuous, contradicting the module docstring that rule iv refuses only when the directory holds nothing at all.
Class: doc-contradicts-code
Resolution: open

### b28cfbad.3 [low] .ci/rediacc_ci/tests/gates/test_gate_review_resolutions.py:412
Anchor: in-diff
Claim: The selftest count assertion still checks count >= 41 although the selftest floor was raised to 54, so this test would not notice the selftest losing up to 13 of its controls.
Class: missing-control-test
Resolution: open
