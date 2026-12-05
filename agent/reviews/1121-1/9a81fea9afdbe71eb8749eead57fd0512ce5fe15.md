# Review 9a81fea9: test(hooks): a guard crash's summary line names the exception, not the traceback's last caret row

Commit: 9a81fea9afdbe71eb8749eead57fd0512ce5fe15
Repo: console
Branch: 1121-1
Parent: c64fb60858f09f17919cc3636da131099c7adac8
Patch-Id: a8bcc2cf961cba753287d8d00aea44763c9942d1
Reviewed-At: 2026-12-03T07:59:50Z
Model: claude-haiku-5-5
Cost: $0.0016 USD, 1 call(s), 10.6s
Diff: 1416 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Test-harness diagnostic output fix only; no user-facing change.
Dropped: 0
Body-Sig: ba27df57ab67c41c

## Findings

### 9a81fea9.1 [low] .claude/rediacc_hooks/guards/test-block_unverified_push.py:87
Anchor: in-diff
Claim: The summary format changes (exception line instead of 600-byte tail) but no assertion in this diff checks the new `CRASH`/summary text, so a later regression back to a caret row would not fail any test shown here.
Class: missing-control-test
Resolution: fixed c16b95a0010f0f8d247d80b0adc3f39569bfe7d2 | d778be9d 2026-12-05T09:27:45Z
