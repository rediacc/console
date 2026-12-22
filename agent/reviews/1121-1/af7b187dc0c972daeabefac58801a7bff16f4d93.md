# Review af7b187d: fix(ci): bound the git calls of the ci, deploy, infra, pr, proof and review tools

Commit: af7b187dc0c972daeabefac58801a7bff16f4d93
Repo: console
Branch: 1121-1
Parent: c092a9f3b82bf7a0c9b130cf1cda30016acf2fb8
Patch-Id: 81a036f57240c7218cd2925167b4533a34645e1b
Reviewed-At: 2026-12-22T11:28:36Z
Model: claude-haiku-5-5
Cost: $0.0083 USD, 1 call(s), 36.4s
Diff: 37820 bytes, 16 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug,ci why=CI and agent tooling only: bounds hung git subprocess calls; no user-facing change, release note is none.
Dropped: 0
Body-Sig: 42f46f9995a2584e

## Findings

### af7b187d.1 [medium] .ci/rediacc_ci/ci/scope_shadow.py:322
Anchor: in-diff
Claim: The new `except subprocess.TimeoutExpired: return 124, ""` path in scope_shadow's `_git` is not exercised by any test in this commit (no test file is touched), so a regression that drops or changes the timeout handling would still pass the suite.
Class: missing-control-test
Resolution: open

### af7b187d.2 [low] .ci/rediacc_ci/ci/scope_shadow.py:531
Anchor: in-diff
Claim: When the diff-tree call times out, `contextlib.suppress` swallows the TimeoutExpired and the classifier then reads a short or empty changed.raw as no change; the comment documents this, but no test pins the behaviour.
Class: missing-control-test
Resolution: open

### af7b187d.3 [low] .ci/rediacc_ci/review/claude_review_gate.py:284
Anchor: in-diff
Claim: A git_bounded call that times out returns rc 124, which hits the `returncode != 0` branch and returns [] exactly as if .gitmodules were absent, so a hung git now silently yields an empty submodule list; review_status.submodule_paths has the same shape.
Class: other
Resolution: open
