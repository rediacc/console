# Review 427fbf9a: fix(hooks): many plans at once replaces the single plan per PR

Commit: 427fbf9a69d49cdbee0e0e14bac3a1ed7461d8af
Repo: console
Branch: 1121-1
Parent: 41e6d060b2fdaebafed3de59f34d93eb6101cf83
Patch-Id: e246f2135584280d3bc9a2caee9e2f4ace081dcb
Reviewed-At: 2026-12-10T02:30:05Z
Model: claude-haiku-5-5
Cost: $0.0129 USD, 1 call(s), 48.0s
Diff: 144326 bytes, 27 files, truncated: yes
Unreviewed: .claude/hooks/stop/wl_standdown.py, .claude/hooks/stop/worklist_messages.py, .claude/rediacc_hooks/guards/block_admin_merge.py, .claude/rediacc_hooks/guards/block_push_to_protected_branch.py, .claude/rediacc_hooks/plan_gate.py, .claude/rediacc_hooks/tests/test_wl_loop_next.py, .claude/rediacc_hooks/tests/test_wl_pr_scope_stop.py, .claude/rediacc_hooks/tests/test_wl_prscope.py, .claude/rediacc_hooks/tests/test_wl_queue_settings.py, .claude/skills/pr-epics/SKILL.md, CLAUDE.md
Verdict: findings
Attempt: 1
Labels: bump=none kind=bug why=Internal hook and process change; release note says none, so no user-facing bump.
Dropped: 0
Body-Sig: 87173aef2de010a6

## Findings

### 427fbf9a.1 [medium] .ci/config/scope-mirrors.json:130
Anchor: in-diff
Claim: The new pr.plan-set and pr.queued-plan-start mirror entries point at agent/plans/QUEUE.md, which this commit does not change, so check:ci-scope-mirrors cannot pass on this commit's tree until the separate lead-applied QUEUE.md patch lands, as the commit message itself concedes.
Class: other
Resolution: open

### 427fbf9a.2 [low] .claude/hooks/post-bash/refresh_pr_body.py:11
Anchor: in-diff
Claim: The comment says the written `Plan:` line scopes the Stop hook, but after this commit the Stop hook scope is plan_gate.live_plan_set, which also includes every Promoted plan with an open box, so the Plan line no longer scopes it alone.
Class: doc-contradicts-code
Resolution: open
