# PLAN: land queue speed, round 2 -- lazy base, overlapped floors, wider batches, a quiet push run, and a green full check

Status: approved -- ASKED:2026-12-19T17:56Z (operator /ask after a validated read of the 2026-12-19 batch logs: all four speed-ups built by the lead directly, batches of 8 with mixed areas now, the push run skips while known failures remain, and a wave clears the 64 failing gates of the full check)
Depends-On: no-dep -- every box edits code already on the branch
Owner: d778be9d
First-Seen: 2026-12-19
Updated: 2026-12-19
Priority: P1 -- the land queue is the session's bottleneck: 30 batch-minutes per landed lease on 2026-12-19, about 50 entries waiting
Concurrency: exclusive -- one inline implementer edits the land queue, the land run and the area code in order; the QS7 wave writes other files
Owns: agent/plans/PLAN-land-queue-speed-2.md, .ci/rediacc_ci/dev/land_queue.py, .ci/rediacc_ci/dev/worktree_land_run.py, .ci/rediacc_ci/dev/land_delta.py, .ci/rediacc_ci/dev/land_groups.py, .ci/rediacc_ci/dev/lease_weight.py, scripts/dev/land_queue_stats.py, .ci/rediacc_ci/tests/test_dev_land_queue*.py, .ci/rediacc_ci/tests/test_dev_worktree_land_run*.py, .ci/rediacc_ci/tests/test_dev_land_delta*.py, .ci/rediacc_ci/tests/test_dev_land_groups*.py, .ci/rediacc_ci/tests/test_dev_land_queue_stats.py

## Rulings

- ASKED:2026-12-19T17:56Z "All four": lazy base (QS1), floors overlapped with the previous batch (QS2), no direct landings from the lead plus stale-lock recovery (QS3), cheap holds before the floor (QS4); built by the lead directly in the main checkout, not by writers in leases (the queue they speed up would hold them).
- ASKED:2026-12-19T17:56Z "Raise to 8, mixed, now" (QS5): a batch takes up to 8 leases and joins disjoint areas. This replaces the 2026-12-11 same-area grouping (GROUP_CAP 4, item 1ced6044, commit 750ae527f4), whose motive, an hour of blame confirmation, is gone (blame by halving now takes 41-66 s). It stays under the 12-lease cap of ASKED:2026-12-09T13:53Z.
- ASKED:2026-12-19T17:56Z "Skip while known failures remain" (QS6): the push run starts only once the failing gates of its previous run are green on the tip, and only while the queue is idle.
- ASKED:2026-12-19T17:56Z "Yes, clear the 64 now" (QS7): a writer wave clears the 64 gates the full check (push run 2566) fails, so pushes to the draft PR resume.
- Not built: holding only the leases whose paths select a red gate. The validation found it would have released at most 1 of the 87 area holds in the window (`check:test-shared` declares `packages/cli/**`), so the hold rule stays as ruled on 2026-12-04.
- The GitHub copy is not the backup: `rediacc_ci.dev.gitlab_backup` keeps the branch on GitLab (10 commits behind HEAD at 17:5xZ, last run ok), so pushes matter for the draft PR's CI, not for safety.

## Context

Measured on 2026-12-19 and validated by three read-only agents (reports /home/developer/.cache/d778-wr3/validate-base.md, validate-floor.md, validate-push-hold-batch.md):

- Base: 28 runs, 341 minutes. Base runs every touched gate without a cached status before the picks (`.ci/rediacc_ci/dev/land_delta.py:372-374`); after the picks only a red gate not already open asks base for a reading (`.ci/rediacc_ci/dev/land_delta.py:391-408`). A lazy base would still need 147-152 of the 770 base gate runs; it saves 245-284 minutes a day, or about 141 if the gates selected by uncommitted main-checkout paths must stay eager. `check:ci-guard-mutations-hooks` (404 s, carry-exempt kind `history`, `.ci/policy/carry-exempt.json:307-310`) ran in 26 of 28 bases.
- Floors: 362.5 of 413 start-to-batch minutes; floors of one batch run 3 at once; no floor overlaps a batch (`drain()`); a moved tip never invalidates a floor; 253-266 floor minutes could hide behind the previous batch; two floors hit the 3540 s deadline and held the drainer 120 minutes; the queue logs no floor duration. Floor receipts (LS2) were reused 0 times: 1 receipt in 182 lease dirs, 25 of 176 trees carry the writer, a submodule-dirty tree never gets one.
- Lock: 127 minutes over 4 waits, all on direct `worktree land` runs from the lead session; a timeout-killed run left the lock stale for 87 minutes.
- Holds before the floor: dependency holds already run first; floors later deferred for an open area (37, about 31 min) or a pick conflict (12, about 30 min).
- Batches: 30 of 47 carried exactly 4 leases; 27% of carried leases landed; a red or unjudged lease is attributed per lease with no rollback, only a pick conflict rolls back.
- Push run: 2543 and 2566 each ran 418 gates for about 7600-7800 s and failed 64 gates (`check:ci-pytest` timed out at 5237 s); both at CPU weight 1000, the batch gates' weight, and a batch was running for 100% of each; no push left the step since 2026-12-07.
- Deferral counts in the jsonl are inflated by 50 `n: null` twins (real 2026-12-19: 107 deferrals, 36 open area), which `scripts/dev/land_queue_stats.py` counts (worklist #bd70e762).

## Boxes

### Phase 1 -- the land queue spends less fixed time per batch
Wire: none -- land-queue tooling, live for the drainer as each box lands

- [x] QS1 [lead] Lazy base: before the picks run only the gates the uncommitted main-checkout paths select (they cannot be read in a pinned copy); after the picks, read base for the gates red after the picks, in the pinned copy at the pre-pick commit, then judge. Three safety rules: a pinned-copy failure is UNJUDGED, never a fallback to the checkout (`.ci/rediacc_ci/dev/worktree_land_run.py:3502-3515` today falls back); a gate read lazily gets the same receipt and `known` entry an eager read would; the land lock is held across the lazy read. Accept: a test that a batch whose gates are green after the picks runs no base gate beyond the checkout-selected ones, a test that a post-pick red is read at the pre-pick commit and excused only when red there too, a control that a pinned-copy failure reads as UNJUDGED; pytest of the land-run and land-delta tests rc=0.
    (ticked) 2026-12-19T20:12:35Z by d778be9d: landed commit:a5baa348a2; RED-FIRST rc=1 with the eager runner, GREEN pytest test_dev_worktree_land_run_lazy_base.py rc=0 (4 passed: green batch runs no base gate; red also red at pre-pick commit excused; red green there stays new; unavailable pinned copy reads UNJUDGED), land-run/land-delta/land-confirm/land-queue suites rc=0 (923)
- [x] QS2 [lead] Floors overlapped: while a batch runs its gates, the drainer floors the next pending entries (the same 3 at a time, in their lease trees, at the floor weight); a floor result stays valid until the lease gets a new commit, a refresh or a dirty tree; the floor deadline drops from 3540 s to 1200 s, and a deadline hit defers the lease as UNJUDGED instead of holding the drainer; every floor writes its duration to the entry log. Accept: a test that a pending entry's floor result taken during the previous batch is used without a second floor, a control that a new commit voids it, a test of the deadline; pytest rc=0.
    (ticked) 2026-12-19T19:57:32Z by d778be9d: landed commits:493936718f (1200 s deadline, unjudged deferral, floor-time line) and 6aea86b577 (EarlyFloors); pytest test_dev_land_queue_holds.py rc=0 (22 passed: early result used without a second floor, new commit and dirty tree void it, deadline test), test_dev_land_queue*.py rc=0 (373)
- [x] QS3 [lead] No direct lands beside the drainer: `worktree land <id> --all` run while the drainer is alive enqueues the lease as a priority entry instead of taking the land lock (an explicit `--direct` keeps the old path for a repair the operator names); a land lock whose holder pid is gone is taken over at once with a log line. Accept: tests of both; pytest rc=0.
    (ticked) 2026-12-19T18:18:19Z by d778be9d: landed a29e0f9937 (worktree.queued_instead and cmd_land_cli, land_queue enqueue priority and _start_order); pytest rc=0, 424 passed; the stale-lock takeover already existed (validate-floor.md item 5)
- [x] QS4 [lead] Cheap holds before the floor: an entry whose leases touch an open area is held before its floor runs, and a trial pick (`git merge-tree` of each lease's net diff onto the tip) defers a lease whose picks cannot apply before any floor or base is spent, letting through what the land resolvers fix. Accept: tests that an area-held and a conflicting lease spend no floor, a control that a resolver-fixable conflict still goes to the batch; pytest rc=0.
    (ticked) 2026-12-19T19:42:57Z by d778be9d: landed commit:df535486bf; RED-FIRST rc=1 with dependency-only holds, GREEN pytest test_dev_land_queue_holds.py rc=0 (9 passed: area-held and conflicting leases spend no floor; resolver-covered conflict and area not read at HEAD go to the batch), test_dev_land_queue*.py rc=0 (351)
- [x] QS5 [lead] Batches up to 8, mixed areas: `_merge_pending` joins pending entries of any area up to 8 leases (`land_groups.GROUP_CAP` 4 to 8 for area joins, disjoint areas allowed), adapting: +2 after a batch with no new red, halved after one, floor 2, ceiling 8. Accept: tests of the join and the adaptation; pytest rc=0.
    (ticked) 2026-12-19T18:05:16Z by d778be9d: landed 7e2e27dff4 (land_groups.batch_limit/next_limit/record_batch, land_queue._merge_pending and _area_split mix areas, size_outcome moves the limit); pytest test_dev_land_queue*.py rc=0, 343 passed
- [x] QS6 [lead] Quiet push run: the push run after a batch starts only when every gate its previous run failed is green on the tip (read from the green marker's known map and the last push log), and only while no batch is running; otherwise it logs why it did not start. Accept: tests of both conditions and a control that a green previous run still starts; pytest rc=0.
    (ticked) 2026-12-19T18:08:52Z by d778be9d: landed 37081b33fb (land_queue.push_hold read at dispatch and when the worker takes a job, CiQuickPush.wait_idle); pytest test_dev_land_queue*.py rc=0, 350 passed

### Phase 2 -- a green full check, then pushes resume
Wire: none -- gate repairs, live on landing

- [ ] QS7 [writer] Clear the 64 gates push run 2566 failed (list in /home/developer/.cache/d778-wr3/push-reds.txt), grouped by the files each fix touches, fixed directly in the main checkout per the tip-red-first rule of `.claude/commands/writers-now.md` section 2; gates already fixed by queued leases are confirmed after those land. Accept: `npm run ci:quick` rc=0 on the tip, then a push to the draft PR.
- [x] QS8 [lead] Riders: `scripts/dev/land_queue_stats.py` counts each deferral once (drop the `n: null` twins, worklist #bd70e762), with a test. Accept: pytest of test_dev_land_queue_stats.py rc=0.
    (ticked) 2026-12-19T18:11:29Z by d778be9d: landed d4b3fe5617 (scripts/dev/land_queue_stats.py distinct_deferrals); pytest test_dev_land_queue_stats.py rc=0, 8 passed; the 2026-12-19 run reads 107 deferrals

### Phase 3 -- measure
Wire: none -- a measurement, nothing ships

- [x] QS9 [lead] Measure one day after QS1-QS6 land with `python3 scripts/dev/land_queue_stats.py --since <ISO>`: batch-minutes per landed lease, base and floor minutes, lock wait, batches landing nothing, against the 2026-12-19 figures above. Accept: the numbers recorded here.
  (result 2026-12-20T10:43Z, recorded on 11.5 h of data at the operator's choice "Record now", ASKED:2026-12-20T10:43Z) `python3 scripts/dev/land_queue_stats.py --since 2026-12-19T22:11` rc=0: 28 batches, 8 landing nothing (0.5 of 11.0 batch-hours), 37 leases landed, 17.9 batch-minutes per landed lease (30 on 2026-12-19), 43 deferrals over 36 leases (15 open area, 13 floor red, 10 pick conflict, 4 dirty main checkout, 1 other).
  From the entry logs (`step phase <x> rc= <s>s` lines of .git/rediacc-land-queue/<n>.log, 25 entries): base 172.2 min (377.2 min over 38 entries on 2026-12-19 before 22:11Z), lock wait 0.0 min (40.2 min earlier that day; the 127 min above counted the lead's direct lands), floor time on the batch path 39.0 min over 61 lines, early floors run during the previous batch 56.2 min over 21. The stats script reports neither base, floor nor lock minutes (tracked as a finding); the full-day figure follows as a note after 2026-12-20T22:11Z.
    (ticked) 2026-12-20T10:43:55Z by d778be9d: python3 scripts/dev/land_queue_stats.py --since 2026-12-19T22:11 rc=0 over 11.5 h (operator "Record now" ASKED:2026-12-20T10:43Z): 17.9 batch-minutes per landed lease against 30, base 172.2 min against 377.2, lock wait 0.0 against 40.2, 8 of 28 batches landing nothing; numbers recorded under the box at agent/plans/PLAN-land-queue-speed-2.md:62
