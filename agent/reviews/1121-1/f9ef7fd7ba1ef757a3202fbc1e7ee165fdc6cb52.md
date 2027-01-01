# Review f9ef7fd7: test(hooks): the member-call row of the worktree guard avoids the adjacent verb

Commit: f9ef7fd7ba1ef757a3202fbc1e7ee165fdc6cb52
Repo: console
Branch: 1121-1
Parent: 1a21bbe08073d2b369bb0c8352076b0544a0f706
Patch-Id: 8ca13f2a2a1614340417b6e6a6a022d7a2fc421a
Reviewed-At: 2026-12-11T11:48:13Z
Model: claude-haiku-5-5
Cost: $0.0016 USD, 1 call(s), 10.0s
Diff: 847 bytes, 1 files, truncated: no
Unreviewed: (none)
Verdict: findings
Attempt: 1
Labels: bump=none kind=none why=Test-fixture-only change to a hook test row; no user-facing behaviour changes.
Dropped: 0
Body-Sig: 96577568a0672e51

## Findings

### f9ef7fd7.1 [low] .claude/rediacc_hooks/guards/test-block_worktree_add.py:567
Anchor: in-diff
Claim: The worktree_member_call.ts row no longer contains the worktree.add(...) call its name describes, so if the guard wrongly refuses that exact adjacent-verb member call, no row in this dict is changed to catch it; the case is only covered if another row in the file exercises it.
Class: missing-control-test
Resolution: open
