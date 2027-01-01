# Review 02b0dcdb: fix(hooks): the wake-up timer lock extends under a file lock and a dead timer fires as of now

Commit: 02b0dcdb8ff1bce9e45dcdb26eecd98e26066ddd
Repo: console
Branch: 1121-1
Parent: 5b0775e8600c15a5542ca4b4a2af817dc583f32a
Patch-Id: 5812b1172ba6b96635a507afb237770c2211a674
Reviewed-At: 2026-12-05T11:33:28Z
Model: claude-haiku-5-5
Cost: $0.0038 USD, 1 call(s), 19.5s
Diff: 7178 bytes, 2 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Fixes dead-timer fire time and a lost-update race in lock extension; no user-facing feature.
Dropped: 0
Body-Sig: 79b370676f749418

## Findings

### 02b0dcdb.1 [low] .claude/hooks/stop/wl_wake.py:96
Anchor: in-diff
Claim: The extend docstring says the holder is returned unchanged when its own time is later, but the new code at line 109 returns `current`, the on-disk lock re-read under the flock, which can differ from `holder`.
Class: doc-contradicts-code
Resolution: fixed dbcef3227b56971896217334226a5a91dbd3dd1f | d778be9d 2026-12-06T23:35:14Z

### 02b0dcdb.2 [medium] .claude/hooks/stop/wl_wake.py:103
Anchor: in-diff
Claim: If the lock file was removed by release() between the arm's earlier read and the flock, `read_lock(me) or holder` falls back to the stale holder and line 113 recreates the lock with the exited timer's pid and the new until; nothing in the diff takes the guard in release(), so the race is not closed.
Class: other
Resolution: fixed 06b604d7ffce7513e22dc61809e2c53259b92ee0 | d778be9d 2026-12-10T02:06:35Z
