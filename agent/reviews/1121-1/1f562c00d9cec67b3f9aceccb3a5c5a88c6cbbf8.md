# Review 1f562c00: fix(hooks): box audit reads Plan-Box trailers from submodule logs

Commit: 1f562c00d9cec67b3f9aceccb3a5c5a88c6cbbf8
Repo: console
Branch: 1121-1
Parent: fe41d17cca33506459fec2123831cd38dd4804f2
Patch-Id: b836f2dc7e203a15316dc910b362ee48123c590f
Reviewed-At: 2026-12-04T07:25:43Z
Model: claude-haiku-5-5
Cost: $0.0080 USD, 1 call(s), 46.3s
Diff: 14182 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Hook-internal fix to box audit reading submodule trailers; Release-Note: none.
Dropped: 0
Body-Sig: 3e0e937ecf8bbef8

## Findings

### 1f562c00.1 [medium] .claude/hooks/stop/wl_boxaudit.py:204
Anchor: in-diff
Claim: When the base gitlink is absent from the submodule checkout, the retry `git log tip` (no `^old`) walks the submodule's whole history, so a trailer committed before the base is charged to an in-range console commit and reads as landed in base..HEAD.
Class: other
Resolution: fixed 0bb87368360756ba9cf8b2e26a2f00d9dd660e1d | d778be9d 2026-12-04T08:08:33Z

### 1f562c00.2 [medium] .claude/rediacc_hooks/tests/test_wl_boxaudit.py:1038
Anchor: in-diff
Claim: The no-checkout case removes the submodule after its only new commit (line 1034) carries no Plan-Box trailer, so the test passes whether or not the missing checkout is skipped; it does not exercise the skip the commit message claims.
Class: missing-control-test
Resolution: fixed 0bb87368360756ba9cf8b2e26a2f00d9dd660e1d | d778be9d 2026-12-04T08:08:33Z

### 1f562c00.3 [low] .claude/rediacc_hooks/tests/test_wl_boxaudit.py:680
Anchor: in-diff
Claim: With the `low` assertion dropped, nothing in this test still checks that a non-smart effort level does not block plan-box-owed; this is acceptable only because the level is being removed elsewhere.
Class: missing-control-test
Resolution: fixed 5c5d831cdfa0782085125aa4fa67f8cbc3788223 | d778be9d 2026-12-04T13:15:55Z
