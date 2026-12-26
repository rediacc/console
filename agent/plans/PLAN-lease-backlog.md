# PLAN: Lease backlog -- the pipeline says when to drain, set-aside leases cost no disk, and leases come back on their own

Status: approved -- operator in chat on 2026-12-20, shortly before 13:00Z ("go ahead, write the backlog plan with the brief changes implement the tasks inline immediately"), after the disk filled to 0 MB with 163 lease trees and the operator asked why the idle trees could not land
Depends-On: no-dep -- every box edits code already on the branch
Owner: d778be9d
First-Seen: 2026-12-20
Updated: 2026-12-20
Priority: P1 -- on 2026-12-20 the disk filled (0 MB free), 89 leases sat set aside and every command failed until 64 GB of trees were reclaimed by hand
Concurrency: exclusive -- one inline implementer (the lead) edits the land queue, the gc, the brief and the writers-now refill in order
Owns: agent/plans/PLAN-lease-backlog.md, .ci/rediacc_ci/dev/land_backlog.py, .ci/rediacc_ci/dev/land_queue.py, .ci/rediacc_ci/dev/lease_slim.py, .ci/rediacc_ci/dev/worktree_gc*.py, .ci/rediacc_ci/dev/worktree_land_run.py, .ci/rediacc_ci/tests/test_dev_land_backlog*.py, .ci/rediacc_ci/tests/test_dev_land_queue*.py, .ci/rediacc_ci/tests/test_dev_lease_slim*.py, .claude/hooks/stop/wl_writersnow.py, .claude/rediacc_hooks/tests/test_wl_writersnow*.py, scripts/dev/brief_facts.py, .claude/commands/brief.md, .claude/commands/writers-now.md

## Rulings

- Operator 2026-12-20, in chat after `/brief`: "so then we must update the custom brief commands & prompts in a way that we should go with a clearer direction?", then "go ahead, write the backlog plan with the brief changes implement the tasks inline immediately". The lead builds every box inline, in the main checkout.
- The disk clean-up of the same day (lease gc, the Go build cache, temp output older than two days, `gc --slim` of 57 idle leases) was approved in three AskUserQuestion answers that afternoon and is not part of this plan.

## Context (measured 2026-12-20)

- 163 lease trees under `.claude/worktrees/`, each a full checkout with seeded dependencies; `worktree gc --write` removed 6 and kept 179 rows because they hold unlanded commits; `gc --slim --write` freed 34 GB from 57 idle leases.
- Land queue: 31 to 37 leases landed that day, while one session started dozens of writers; 89 leases set aside in the morning, 62 after the recheck workflow wf_536209ee-39d.
- Why leases sat aside (the recheck of all 89): 35 blocked by a red check on the tip (test-skip constructs, the CI lane budget, the hook line budget, import order), 18 conflicting with a moved tip, floor runs past their 600 s bound at load 100+, 9 superseded copies whose work had landed under other shas, held never by hand.
- Nothing told the lead or the operator to stop starting writers: `/brief` printed prompts that start more code, and the writers-now refill (`wl_writersnow.short`, CAPACITY_FLOOR 12) asked for writers whatever the queue held.

## Boxes

### Phase 1: one verdict that sets the direction (LB1-LB3)

Wire: none -- agent tooling; each box's accept runs the code where it is used (the module, the brief gatherer, the stop hook's refill).

- [x] LB1 [lead] One pipeline verdict: `.ci/rediacc_ci/dev/land_backlog.py` reads the land queue (open entries, set-aside leases), the green marker's open areas, free disk and load, and answers `repair` (a red check holds an area on the tip), `drain` (set-aside or open entries past their limits, or free disk under its floor) or `build`, with the numbers and the reason; `python3 -m rediacc_ci.dev.land_backlog` prints it. Tests: each verdict from fixture inputs, and a read failure answers `unknown`, never `build`. Accept: `PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest .ci/rediacc_ci/tests/test_dev_land_backlog.py -q` rc 0.
    (ticked) 2026-12-20T13:03:30Z by d778be9d: landed commit:fc63d91922; PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest .ci/rediacc_ci/tests/test_dev_land_backlog.py -q rc=0 (8 passed)
- [x] LB2 [lead] `/brief` leads with the verdict: `scripts/dev/brief_facts.py` prints a `## Pipeline health` fact from LB1, and `.claude/commands/brief.md` shows it at the top and picks the copy-paste prompts by it: `repair` prompts fix the red checks first, `drain` prompts land and recheck the queue, and only `build` prompts start new code; hand-run drills stay offered in every state. Accept: `python3 scripts/dev/brief_facts.py` prints the `## Pipeline health` section with a verdict, rc 0.
    (ticked) 2026-12-20T13:06:43Z by d778be9d: landed commit:b8de52134d; python3 scripts/dev/brief_facts.py rc=0 printing ## Pipeline health with the REPAIR verdict
- [x] LB3 [lead] Back-pressure on the writer refill: `wl_writersnow` asks for REFILL writers only while the verdict is `build` (an `unknown` verdict does not hold it back); under `repair` it offers only `REPAIR-` clusters, under `drain` none, and its message names the verdict and its reason. `.claude/commands/writers-now.md` says so. Tests: a drain verdict silences the refill, a repair verdict keeps only REPAIR clusters, build and unknown refill as before. Accept: the writers-now refill tests rc 0.
    (ticked) 2026-12-20T13:13:10Z by d778be9d: landed commit:ec11240937; python3 .claude/hooks/stop/test-wl_writersnow-refill.py rc=0 (199 cases)
### Phase 2: the queue cleans up after itself (LB4-LB8)

Wire: none -- agent tooling inside the land queue, the gc and the land run, each proved by its own tests.

- [x] LB4 [lead] A set-aside lease costs no disk: when the land queue defers a lease, its seeded dependencies are slimmed at once through `lease_slim` (the floor's re-seed already restores them before the next floor). Test: a deferred lease's record carries the slimmed mark and its dependency dirs are gone; a landed or queued lease is untouched. Accept: the land queue and lease slim tests rc 0.
    (ticked) 2026-12-20T13:15:55Z by d778be9d: landed commit:aa2f745b8e; pytest test_dev_land_queue_slim.py and every test_dev_land_queue*.py rc=0 (381 passed)
- [x] LB5 [lead] Leases come back on their own: when a repair lands and the green marker closes an area, the drainer requeues every lease deferred only because of that area. Test: an area-deferred lease is requeued after its area closes; a lease deferred for a conflict or a floor red is not. Accept: the land queue tests rc 0.
    (ticked) 2026-12-20T13:16:00Z by d778be9d: present before the plan: commit:1b93820129 added _recheck_held_areas (.ci/rediacc_ci/dev/land_queue.py:3491), whose area closure requeues the released leases; pytest .ci/rediacc_ci/tests/test_dev_land_queue_area_release.py rc=0 within the 381-test land queue run
- [x] LB6 [lead] A floor that only ran out of time is retried, not set aside: a floor whose only non-zero steps are NOT-FINISHED at their bound is requeued once at the back of the queue with the reason named; a second time-out sets it aside as now. Test: both paths. Accept: the land queue tests rc 0.
    (ticked) 2026-12-20T13:18:28Z by d778be9d: landed commit:79b1de9178; pytest test_dev_land_queue_unjudged.py and every test_dev_land_queue*.py rc=0 (384 passed)
- [x] LB7 [lead] gc collects a lease whose work already landed: a lease whose every commit's patch-id (or `cherry picked from` line) is on the branch is collected like a landed one, and a lease held never with `--by` a landed superseder is collected. Test: a twin lease is collected, a lease with one unmatched commit is kept. Accept: the gc tests rc 0.
    (ticked) 2026-12-20T13:22:56Z by d778be9d: landed commit:f02bda223d; pytest test_dev_worktree_lease.py test_dev_worktree_gc_slim_queue.py rc=0 (400 passed)
- [x] LB8 [lead] The batch landing checks guard line budgets on the combined tree (#2bca3ce9): after the picks and before the commit, `check:ci-hook-exec-baseline` runs when any picked commit touched `.claude/rediacc_hooks/guards/` and defers the lease whose pick pushed a guard past its budget. Test: two picks each inside the budget that sum past it defer the second. Accept: the land run tests rc 0.
  (corrected 2026-12-20, d778be9d) The premise does not hold: the batch landing already runs check:ci-hook-exec-baseline on the combined post-pick tree, since `.claude/rediacc_hooks/guards/**` is among its declared inputs, and the land log of queue entry 2660 (line 46, under the git common dir) reads "red: lease agent-a139a820e003a9d11: new red: check:ci-hook-exec-baseline; its ticks, after-picks and gc are withheld and the lease is kept", then opens family:ci-hook with a repair brief (lines 89 to 91). Landing and opening an area, rather than rolling the picks back, is the land's design; the cost on 2026-12-20 was the repair waiting, which LB1-LB3 now put first (a REPAIR verdict). Nothing to build.
    (ticked) 2026-12-20T13:23:45Z by d778be9d: present before the plan: scripts/ci-runner/manifest.ts:11657 declares the guards as inputs of check:ci-hook-exec-baseline, so the batch landing runs it on the combined post-pick tree, and it opened family:ci-hook for queue entry 2660; correction at agent/plans/PLAN-lease-backlog.md:49
