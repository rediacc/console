# Review dcdde897: test(ci): ending a child process group waits for its last process, not only for the leader

Commit: dcdde897a0a8a3a014ddeca8b2d38ae79d7d879c
Repo: console
Branch: 1121-1
Parent: 43623b9b6cffdbeb2c05155c0dae23b972761e93
Patch-Id: 0146ad89ea6c960497fee5e173b8cad6c1065e98
Reviewed-At: 2026-12-23T12:18:30Z
Model: claude-haiku-5-5
Cost: $0.0033 USD, 1 call(s), 25.7s
Diff: 2581 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Tests-only change to the CI test harness; nothing user-facing ships.
Dropped: 0
Body-Sig: e251f28410b99264

## Findings

### dcdde897.1 [medium] .ci/rediacc_ci/tests/test_runtmp.py:384
Anchor: in-diff
Claim: The comment says every process of the session holds the pipe so its end ends all of them, but a process that redirects or closes its stdout (or daemonizes) does not hold the pipe, so pipe EOF does not mean every process has exited.
Class: doc-contradicts-code
Resolution: open

### dcdde897.2 [medium] .ci/rediacc_ci/tests/test_runtmp.py:409
Anchor: in-diff
Claim: After pipe EOF the orphaned subshell can still be an unreaped zombie for a while, so /proc/<pid> exists and this assertion fails intermittently even when the process has exited.
Class: other
Resolution: open

### dcdde897.3 [medium] .ci/rediacc_ci/tests/test_runtmp.py:389
Anchor: in-diff
Claim: If child.stdout.read raises in the reader thread (for example a UnicodeDecodeError on text=True output), the thread dies silently, is_alive() is False, and the assertion passes although the pipe may still be open.
Class: swallowed-error
Resolution: open
