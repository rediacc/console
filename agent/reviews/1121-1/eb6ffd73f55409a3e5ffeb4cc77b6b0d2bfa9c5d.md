# Review eb6ffd73: fix(ops-health): judge_status checks the doc before the config

Commit: eb6ffd73f55409a3e5ffeb4cc77b6b0d2bfa9c5d
Repo: console
Branch: 1121-1
Parent: a889dede038737814be9c721c36a78bc77a5d33d
Patch-Id: d047db3a78cb790a7a1fbf76612bd0c230c4dafb
Reviewed-At: 2026-12-16T22:57:57Z
Model: claude-haiku-5-5
Cost: $0.0016 USD, 1 call(s), 9.4s
Diff: 2503 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal agent ops-health tooling fix (Release-Note: none); no user-facing change.
Dropped: 0
Body-Sig: 4f2dcee8c58d0dfd

## Findings

### eb6ffd73.1 [low] .ci/rediacc_ci/ops/ops_health.py:702
Anchor: in-diff
Claim: Because the doc check now returns before the cfg check, a caller passing a non-dict cfg (e.g. None) with a non-dict doc gets a silent rc 2 result instead of the TypeError that the config guard raises for every other doc, so a config programming error is hidden on that path; the new test locks this in without asserting it is intended.
Class: other
Resolution: not-a-bug | the order is the deliberate answer to review 6b54c308.1, which asked that a non-object status doc report rc 2 even when the config is also not a dict (.ci/rediacc_ci/tests/test_ops_health_tls.py:390); a bad config still raises TypeError for every dict doc (test_judge_status_rejects_an_explicit_none_config, :384), so the config error is only unreported when the doc is already an rc 2 failure | d778be9d 2026-12-16T22:58:39Z
