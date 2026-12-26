# Review f9c1f1de: test(ci): close six per-commit review findings on tests and a floor comment

Commit: f9c1f1deba7839b6f6cf691ad82cebb2ea55ab6e
Repo: console
Branch: 1121-1
Parent: 7a2d8af36a07e19b44fc1adab6968332f2bcbecc
Patch-Id: 68f3259dedf6db90e826ad4eb2e6269868d0a7f7
Reviewed-At: 2026-12-10T14:08:37Z
Model: claude-haiku-5-5
Cost: $0.0057 USD, 1 call(s), 31.1s
Diff: 11836 bytes, 4 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=Test and comment changes only; no user-facing behaviour changed.
Dropped: 0
Body-Sig: 4aa8fcbd5ce30a4c

## Findings

### f9c1f1de.1 [medium] .claude/rediacc_hooks/guards/test-block_uncapped_heavy_run.py:379
Anchor: in-diff
Claim: The shadow check passes whenever SHADOWED is absent, but run_chain's return code and the GUARD-RAN marker are never checked, so a runner that dies before importing json (or a chain that never runs) is green even without the sys.path strip.
Class: missing-control-test
Resolution: fixed fd23803cdc5a70f82de5684ef66b4960e364badb | d778be9d 2026-12-19T02:41:02Z

### f9c1f1de.2 [low] .ci/rediacc_ci/tests/gates/test_no_gate_reads_a_pr_body.py:71
Anchor: in-diff
Claim: test_every_leaf_suffix_is_classified skips every leaf that is not a file and has no gates/leaves floor like the sibling test, so if the lock resolves to no existing files it passes with zero suffixes checked.
Class: missing-control-test
Resolution: fixed fd23803cdc5a70f82de5684ef66b4960e364badb | d778be9d 2026-12-19T02:41:02Z
