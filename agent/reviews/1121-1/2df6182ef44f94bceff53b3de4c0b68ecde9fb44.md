# Review 2df6182e: fix(sandbox): the gateway hands sandbox-exec its arguments and no variables of the session

Commit: 2df6182ef44f94bceff53b3de4c0b68ecde9fb44
Repo: private/renet
Branch: 1121-1
Parent: e46cac7665afffd7af40c11837e52f6f34d97da7
Patch-Id: 6e88db34a0b774b40fa2b41d7ba44cb4172cfe6e
Reviewed-At: 2026-12-30T19:58:59Z
Model: claude-haiku-5-5
Cost: $0.0208 USD, 1 call(s), 56.0s
Diff: 37759 bytes, 15 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes sandbox gateway env handling, sshd reload, and exec-root perms; the message says it is unreleased.
Dropped: 0
Body-Sig: 24e1fd36c1eba6a0

## Findings

### 2df6182e.1 [medium] cmd/renet/sandbox_gateway_test.go:483
Anchor: in-diff
Claim: If transferPlan returns an error, t.Skipf ends the whole test, so on a machine without sudo the transfer branch and the AcceptEnv check of clientEnvPrefixes never run and the test passes without checking the change.
Class: missing-control-test
Resolution: fixed a68ccba28b281d0367633f23315b14ffbc143190 | d778be9d 2026-12-30T20:12:41Z

### 2df6182e.2 [medium] pkg/daemon/exec_root.go:21
Anchor: in-diff
Claim: The comment says CloseExecRoot gives the folder to root alone, but the code only chmods it to 0o700 and never changes its owner, so a folder owned by another account stays owned by that account.
Class: doc-contradicts-code
Resolution: open

### 2df6182e.3 [low] pkg/daemon/exec_root.go:16
Anchor: in-diff
Claim: If the parent folder does not exist, prepareExecRoot's Mkdir fails with ENOENT, logs a warning, and dockerd then creates the exec-root with its default mode before reconcile can close it.
Class: other
Resolution: open

### 2df6182e.4 [low] cmd/renet/sandbox_exec.go:276
Anchor: in-diff
Claim: The nameTmpShort comment says it sets TMPDIR to /tmp for any session that asks for it, but the code only does so when readOnlyView is also true, as the second sentence hints.
Class: doc-contradicts-code
Resolution: open
