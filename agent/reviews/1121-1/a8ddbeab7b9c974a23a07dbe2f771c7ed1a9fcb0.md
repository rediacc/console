# Review a8ddbeab: fix(hooks): seven review findings on the survey verb, the skip judgment and a tuner comment

Commit: a8ddbeab7b9c974a23a07dbe2f771c7ed1a9fcb0
Repo: console
Branch: 1121-1
Parent: 49012ed89df079eb88ad88fc31730cc6035a4beb
Patch-Id: 669efc88ee2142278f714d4f5af071b73277d2fb
Reviewed-At: 2026-12-05T08:40:36Z
Model: claude-haiku-5-5
Cost: $0.0075 USD, 1 call(s), 32.8s
Diff: 33664 bytes, 4 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Stop-hook dev-loop tooling fixes only; no user-facing product change.
Dropped: 0
Body-Sig: 14aa603aab97f2f0

## Findings

### a8ddbeab.1 [low] .claude/hooks/stop/wl_writersnow.py:247
Anchor: in-diff
Claim: `_queue_sig_now` catches every Exception, so a programming error in a `current_queue_sig` stub or reader (for example a TypeError from a one-argument stub) is silently read as an unknown queue signature and counted as moved, instead of surfacing.
Class: swallowed-error
Resolution: open

### a8ddbeab.2 [low] .claude/rediacc_hooks/tests/test_wl_writersnow.py:2095
Anchor: in-diff
Claim: The dd8ff8db.2 test asserts only `got.rc != 0`, so it also passes if the verb crashes with an unrelated traceback; the commit's claim that the compile guard exits 1 is not pinned.
Class: missing-control-test
Resolution: fixed e7cf6de77180e1958ec3107155c290265c35d18e | d778be9d 2026-12-05T17:09:51Z
