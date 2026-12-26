# Review cae1c43b: fix(hooks): writers-now movement reads the queue signature, and the refill demand reads host memory

Commit: cae1c43bfd4f4232cb7e82e8db55dc0e59bd66ec
Repo: console
Branch: 1121-1
Parent: 4f2b7341ec3e3b5ed6cf1e241eebab7f7106ec08
Patch-Id: c35707dc5968e82c65b7c166324ae355e59bb549
Reviewed-At: 2026-12-05T09:17:42Z
Model: claude-haiku-5-5
Cost: $0.0161 USD, 1 call(s), 87.5s
Diff: 61618 bytes, 5 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Agent stop-hook tooling only; the commit message states Release-Note none and no product change.
Dropped: 0
Body-Sig: 1da936bbd9ea9821

## Findings

### cae1c43b.1 [medium] .claude/hooks/stop/wl_writersnow.py:1063
Anchor: in-diff
Claim: in_scope matches the bare plan stem as a whole word anywhere in the survey text, so a survey that mentions a common word equal to another ready plan's stem (e.g. prose containing 'model' or 'pricing') keeps that plan's ready boxes in scope and re-creates the false 'dropped' count that 7d8f46bb.2 was meant to remove.
Class: other
Resolution: open

### cae1c43b.2 [low] .claude/hooks/stop/wl_writersnow.py:11
Anchor: in-diff
Claim: The module docstring says a plan the survey names nowhere is outside a filtered round's scope, but in_scope keeps every ready box when the survey names none of the ready plans (the capacity docstring states that exception; this paragraph does not).
Class: doc-contradicts-code
Resolution: open

### cae1c43b.3 [low] .claude/hooks/stop/wl_writersnow.py:905
Anchor: in-diff
Claim: mem_available_gb returns None on an unreadable /proc/meminfo, which disables the memory cap and restores the full REFILL demand; this is documented and matches the commit's 'unknown keeps the old demand', but on such a host the OOM guard fails open.
Class: other
Resolution: open
