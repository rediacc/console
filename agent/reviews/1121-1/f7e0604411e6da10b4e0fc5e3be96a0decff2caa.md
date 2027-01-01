# Review f7e06044: fix(proof): the proof cycle stops every process it started in the proof tree when it ends

Commit: f7e0604411e6da10b4e0fc5e3be96a0decff2caa
Repo: console
Branch: 1121-1
Parent: 764708c3ad07f218e5937c24a145e0dfd7986102
Patch-Id: c51614c828412835c8b4ae1f791eb7e093be7b80
Reviewed-At: 2026-12-05T04:27:14Z
Model: claude-haiku-5-5
Cost: $0.0077 USD, 1 call(s), 56.9s
Diff: 7813 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Dev proof-cycle tooling cleanup; commit says Release-Note: none, no user-facing change.
Dropped: 0
Body-Sig: 801a9f611ccc5e2b

## Findings

### f7e06044.1 [medium] .ci/rediacc_ci/dev/proof_cycle.py:966
Anchor: in-diff
Claim: A process still alive after SIGKILL, or whose signal fails with a non-ESRCH OSError (e.g. EPERM), is only logged via log.error in _signal; the cycle's own rc is unchanged and no line reports the survivor, although `stopped: <pid>` was already emitted for it at line 955.
Class: swallowed-error
Resolution: fixed bbf9def55c92f1563873082c88f8b85cfa4daa0f | d778be9d 2026-12-05T04:43:37Z

### f7e06044.2 [medium] .ci/rediacc_ci/dev/proof_cycle.py:957
Anchor: in-diff
Claim: When a new process is a group leader (group == pid, or group in new), os.killpg signals every member of that group, including pre-existing processes outside the tree; e.g. an old shell whose cwd is moved into the tree during the cycle becomes 'new' and its whole job group receives SIGTERM.
Class: other
Resolution: fixed bbf9def55c92f1563873082c88f8b85cfa4daa0f | d778be9d 2026-12-05T04:43:38Z

### f7e06044.3 [low] .ci/rediacc_ci/dev/proof_cycle.py:975
Anchor: in-diff
Claim: When the freeze returns rc!=0, _run_locked returns without taking a baseline or calling stop_started, so processes the cycle started before the freeze failed are never stopped, which contradicts the commit's 'when it ends' contract.
Class: other
Resolution: not-a-bug | .ci/rediacc_ci/dev/proof_cycle.py:515 sets ctx.tree only after the freeze returns; no cycle process exists when the freeze fails, so there is nothing to baseline or stop | d778be9d 2026-12-05T04:37:27Z

### f7e06044.4 [low] .ci/rediacc_ci/dev/proof_cycle.py:979
Anchor: in-diff
Claim: If stop_started raises inside the finally (e.g. from _rows_in or emit), that exception replaces the original exception from _lines_after_freeze, hiding the real failure.
Class: other
Resolution: fixed bbf9def55c92f1563873082c88f8b85cfa4daa0f | d778be9d 2026-12-05T04:43:39Z

### f7e06044.5 [low] .ci/rediacc_ci/tests/test_dev_proof_cycle.py:1313
Anchor: in-diff
Claim: `started[0].wait(timeout=10) is not None` cannot fail on its own: Popen.wait returns an int or raises TimeoutExpired, so the assertion is vacuous and does not check that the child was stopped.
Class: missing-control-test
Resolution: fixed bbf9def55c92f1563873082c88f8b85cfa4daa0f | d778be9d 2026-12-05T04:43:39Z
