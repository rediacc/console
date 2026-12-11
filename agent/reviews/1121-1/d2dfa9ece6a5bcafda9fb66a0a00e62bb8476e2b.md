# Review d2dfa9ec: fix(hooks): block_long_sleep judges a real sleep, not a Python program that only builds the words

Commit: d2dfa9ece6a5bcafda9fb66a0a00e62bb8476e2b
Repo: console
Branch: 1121-1
Parent: edaa8f3ffefddeefb836a361f5247249e920f279
Patch-Id: 1fadb61bad461ec48f59e2f4634fa0cefaf21aa3
Reviewed-At: 2026-12-08T15:05:43Z
Model: claude-haiku-5-5
Cost: $0.0048 USD, 1 call(s), 29.5s
Diff: 8790 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal hook misfire fix; release note says none, so no user-facing change.
Dropped: 0
Body-Sig: c7d1154f4850c72a

## Findings

### d2dfa9ec.1 [high] .claude/rediacc_hooks/guards/block_long_sleep.py:364
Anchor: in-diff
Claim: `_stdin_python_is_inert` returns True as soon as any one heredoc is an inert Python program, so `if bodies and _stdin_python_is_inert(cmd, cwd): bodies = []` empties the scan for every heredoc in the command; a prose or shell heredoc beside a Python one (the test row at test-block_long_sleep.py line 384 expecting refusal) then has its real pause admitted, which breaks the 2026-08-25 ruling.
Class: security
Resolution: not-a-bug | reviewed commit d2dfa9ec is not on this branch: not an ancestor of HEAD, and no commit of aa829a19dcce2534ae162593186c4cbee33c2fa1..HEAD carries its patch-id or a cherry-pick line naming it -- .claude/rediacc_hooks/guards/block_long_sleep.py:1 reviewed commit is a pre-refresh lease sha, never on the branch; its landed successor f72d797f56 carries Fixes-Review: d2dfa9ec.1 | d778be9d 2026-12-11T18:16:57Z

### d2dfa9ec.2 [medium] .claude/rediacc_hooks/guards/block_long_sleep.py:340
Anchor: in-diff
Claim: The docstring says the function is True only when every heredoc body is inert Python and that a non-Python heredoc fails 'the parse of the joined text', but the code returns True on the first inert Python stdin run and never joins the bodies.
Class: doc-contradicts-code
Resolution: not-a-bug | reviewed commit d2dfa9ec is not on this branch: not an ancestor of HEAD, and no commit of aa829a19dcce2534ae162593186c4cbee33c2fa1..HEAD carries its patch-id or a cherry-pick line naming it -- .claude/rediacc_hooks/guards/block_long_sleep.py:1 reviewed commit is a pre-refresh lease sha, never on the branch; its landed successor f72d797f56 carries Fixes-Review: d2dfa9ec.2 | d778be9d 2026-12-11T18:17:55Z
