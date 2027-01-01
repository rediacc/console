# Review e14f4cd0: fix(hooks): block_roundlog_truncate counts a shell string as a glob expander and reads a literal word by word

Commit: e14f4cd01ae5cefc9efeefa79f5435a552da33f9
Repo: console
Branch: 1121-1
Parent: cd4604f0e620c58a1736a854ded0a9a8b4b4ae56
Patch-Id: 21e1d37a5dbc78e2ad63269533404e553a7b1698
Reviewed-At: 2026-12-12T20:40:27Z
Model: claude-haiku-5-5
Cost: $0.0064 USD, 1 call(s), 41.2s
Diff: 6924 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Guard misfire fix: refusal rules in a dev hook tightened for shell strings and literal words; no user-facing capability added.
Dropped: 0
Body-Sig: bc20aa616e50e50e

## Findings

### e14f4cd0.1 [high] .claude/rediacc_hooks/guards/block_roundlog_truncate.py:270
Anchor: in-diff
Claim: The new `(?<![A-Za-z])r?glob(?!al)` drops the old substring match on `glob`, so a helper such as `fastglob('**')` or `fileglob(...)` no longer counts as an expander and a bare `**` aimed at a round-log directory is admitted where the previous `glob` alternative refused it.
Class: security
Resolution: fixed 95f15f3100e11e671fceb9f375a9009bafa51b8b | d778be9d 2026-12-13T12:42:32Z

### e14f4cd0.2 [medium] .claude/rediacc_hooks/guards/block_roundlog_truncate.py:268
Anchor: in-diff
Claim: The new `_SHELL_STRING` alternative has no test that needs it: each shell-string row also contains `system`, `exec` or `child_process`, which `_SHELL_OR_NAME` already matches, so removing `_SHELL_STRING` would leave every test passing.
Class: missing-control-test
Resolution: open

### e14f4cd0.3 [low] .claude/rediacc_hooks/tests/test_hooks_fixtures.py:2179
Anchor: in-diff
Claim: The node row `c.execFileSync('sh', ['-c', ': > **'])` is refused only through `child_process`/`exec` in `_SHELL_OR_NAME`, because `_SHELL_STRING` needs a contiguous `sh -c` and never matches the list-argv form, so the row does not exercise the shell-string path it is labelled for.
Class: missing-control-test
Resolution: open
