# Review 7eedcd63: fix(hooks): admit a printed Python literal only when no call in the program can reach a process

Commit: 7eedcd63cafae13b3fddbf4c0d347e93b21a1133
Repo: console
Branch: 1121-1
Parent: 0e5369b364384730f9b3b416b8655a443d77d8c6
Patch-Id: 48f2428379f5e11d8165aa9389b81f254ba3dce2
Reviewed-At: 2026-11-29T11:02:27Z
Model: claude-haiku-5-5
Cost: $0.0057 USD, 1 call(s), 41.8s
Diff: 8030 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Agent hook guard fix only; the commit states no release note and no user-facing change.
Dropped: 0
Body-Sig: fe38ab9c7611d2a3

## Findings

### 7eedcd63.1 [medium] .claude/rediacc_hooks/guards/block_long_sleep.py:174
Anchor: in-diff
Claim: A pause printed by a python program with no executor name, piped into a shell (`python3 -c "print('<pause> 900')" | bash`), is admitted: the print literal is dropped in _unprinted and no added row tests output piped into a shell, only Popen stdin.
Class: other
Resolution: fixed 1509f24272a3ffd6bebdb7628b44540bd8fb554f | d778be9d 2026-11-29T11:04:26Z

### 7eedcd63.2 [low] .claude/rediacc_hooks/guards/block_long_sleep.py:144
Anchor: in-diff
Claim: The _is_printer docstring says a logging/logger/log method, but the code also accepts the receivers LOG and LOGGER, and a receiver such as self.logger.info is not matched at all.
Class: doc-contradicts-code
Resolution: fixed 1509f24272a3ffd6bebdb7628b44540bd8fb554f | d778be9d 2026-11-29T11:04:27Z

### 7eedcd63.3 [low] .claude/rediacc_hooks/guards/block_long_sleep.py:165
Anchor: in-diff
Claim: The _unprinted docstring says a literal handed to a logger call is dropped, but only a bare Name receiver (logging, logger, log, LOG, LOGGER) qualifies, so self.logger.info('<pause> 900') keeps its literal and is refused.
Class: doc-contradicts-code
Resolution: fixed 1509f24272a3ffd6bebdb7628b44540bd8fb554f | d778be9d 2026-11-29T11:04:27Z

### 7eedcd63.4 [low] .claude/rediacc_hooks/guards/test-block_long_sleep.py:177
Anchor: in-diff
Claim: The new admitted-write rows cover only sys.stderr.write; no row covers sys.stdout.write, which the code admits in the same branch of _is_printer.
Class: missing-control-test
Resolution: fixed 1509f24272a3ffd6bebdb7628b44540bd8fb554f | d778be9d 2026-11-29T11:04:27Z
