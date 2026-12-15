# Review 264e9de8: fix(enterprise): the signer proof reads a company Worker's staleness by upload time

Commit: 264e9de80fe74b37abec8c0fbab4daecf03bee10
Repo: console
Branch: 1121-1
Parent: e84dd2e2a1c966b23b879a7cd2c93870f0d7a403
Patch-Id: 2fb61960a9ce3e80eb07d6544c74a7f158904e87
Reviewed-At: 2026-12-15T04:31:21Z
Model: claude-haiku-5-5
Cost: $0.0086 USD, 1 call(s), 53.9s
Diff: 16163 bytes, 3 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Proof tooling under .ci only; the commit says no product change.
Dropped: 0
Body-Sig: 3c43ff752a2c9213

## Findings

### 264e9de8.1 [high] .ci/rediacc_ci/enterprise/proof.py:603
Anchor: in-diff
Claim: Once both the upload time and the fix time are known, the label check at line 604 is never evaluated, so a Worker whose recorded version is older than the target but whose newest deployment postdates the fix (for example one rolled back by put_version, which creates a new deployment) is judged current and its signer answers are trusted.
Class: other
Resolution: fixed 16eec01f19a4de9e81acddc3bff731c6e0d3f78e | d778be9d 2026-12-15T12:53:52Z

### 264e9de8.2 [medium] .ci/rediacc_ci/enterprise/lab.py:2943
Anchor: in-diff
Claim: commit_time returns "" whenever `git show` fails, and SIGNER_FIX_COMMIT is the hard-coded short hash 1a83aded, so in a checkout that lacks that commit the proof silently falls back to the label and prints no note when it judges the caller current, leaving the fix inert without any output.
Class: swallowed-error
Resolution: fixed 16eec01f19a4de9e81acddc3bff731c6e0d3f78e | d778be9d 2026-12-15T12:53:52Z

### 264e9de8.3 [medium] .ci/rediacc_ci/enterprise/lab.py:2934
Anchor: in-diff
Claim: worker_uploaded_at and the new commit_time helper, which now drive the signer staleness verdict, have no test in this commit (test_enterprise_lab is not touched and the new tests use only FakeLab), so a wrong created_on pick or a wrong git call would not be caught.
Class: missing-control-test
Resolution: fixed 16eec01f19a4de9e81acddc3bff731c6e0d3f78e | d778be9d 2026-12-15T12:53:53Z

### 264e9de8.4 [low] .ci/rediacc_ci/enterprise/lab.py:421
Anchor: in-diff
Claim: The caller_uploaded_at docstring says the company Worker "was last uploaded", but the value returned is the created_on of the newest deployment record, which a rollback also creates.
Class: doc-contradicts-code
Resolution: fixed 16eec01f19a4de9e81acddc3bff731c6e0d3f78e | d778be9d 2026-12-15T12:53:53Z
