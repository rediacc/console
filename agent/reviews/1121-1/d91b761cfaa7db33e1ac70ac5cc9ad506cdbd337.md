# Review d91b761c: fix(hooks): the wake-timer refusal shows the reason placeholder when --owed-ok is followed by a flag

Commit: d91b761cfaa7db33e1ac70ac5cc9ad506cdbd337
Repo: console
Branch: 1121-1
Parent: 9d87048b7e876744e70ef0382aa0ff689a67d55a
Patch-Id: 0e480106486e940f2bfa6da036443763c04d8937
Reviewed-At: 2026-12-06T11:44:21Z
Model: claude-haiku-5-5
Cost: $0.0021 USD, 1 call(s), 13.9s
Diff: 2756 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Refusal-message suggestion for a hook now shows the reason placeholder instead of repeating a flag; user-visible but internal tooling.
Dropped: 0
Body-Sig: 246b4e62410fa2c1

## Findings

### d91b761c.1 [medium] .claude/rediacc_hooks/guards/block_short_wake_timeout.py:105
Anchor: in-diff
Claim: The docstring still says the reason is 'as wl_wake.py reads it (the word after the flag)', but the new check returns None for a following '--flag' word, which the commit message says wl_wake.py reads as the reason, so the docstring no longer describes what the function does.
Class: doc-contradicts-code
Resolution: not-a-bug | .claude/rediacc_hooks/guards/block_short_wake_timeout.py:104 the _owed_ok docstring already says a following --flag is not a reason | d778be9d 2026-12-06T21:22:26Z

### d91b761c.2 [low] .claude/rediacc_hooks/tests/test_block_short_wake_timeout_form.py:77
Anchor: in-diff
Claim: The new test checks only that the placeholder appears and '--owed-ok --minutes' is absent; it never asserts that the suggested form keeps '--minutes 30', so a regression that drops the timeout from the suggestion would still pass.
Class: missing-control-test
Resolution: open
