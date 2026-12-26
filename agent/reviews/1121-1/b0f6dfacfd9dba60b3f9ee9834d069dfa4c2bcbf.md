# Review b0f6dfac: fix(ci): close the skip-constructs review findings of 0b0b722b

Commit: b0f6dfacfd9dba60b3f9ee9834d069dfa4c2bcbf
Repo: console
Branch: 1121-1
Parent: 81765cfb66472b2e4af23d3562324a18e233f52a
Patch-Id: b8b6f557e8e52a6dd948e54ea324c41d5b847552
Reviewed-At: 2026-11-29T08:51:36Z
Model: claude-haiku-5-5
Cost: $0.0128 USD, 1 call(s), 80.1s
Diff: 32025 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=ci why=CI gate fixes only; release note says no user-facing change.
Dropped: 0
Body-Sig: 506d64545974849c

## Findings

### b0f6dfac.1 [medium] .ci/rediacc_ci/quality/skip_constructs.py:17
Anchor: in-diff
Claim: The module doc says 'Nothing under `agent/` is read either', but this commit makes classes_for read submodule agent/ directories (scan calls classes_for(name, console=not rel)), so the comment is wrong for submodule paths.
Class: doc-contradicts-code
Resolution: fixed 0c6f1a635f2e089db19e14e91faa0ce23e4c56fa | d778be9d 2026-11-29T19:17:25Z

### b0f6dfac.2 [medium] .ci/rediacc_ci/quality/skip_constructs.py:517
Anchor: in-diff
Claim: With console=False the whole EXCLUDED_PREFIXES tuple stops applying to submodule paths, not only agent/ as the commit message and new docstring say, so any other excluded prefix inside a submodule is now scanned; selftest pins only the agent/ route.
Class: other
Resolution: not-a-bug | .ci/rediacc_ci/quality/skip_constructs.py:517 `EXCLUDED_PREFIXES = ("agent/",)` (`skip_constructs.py:65`), so `agent/` is the only excluded prefix | d778be9d 2026-11-29T19:17:51Z
