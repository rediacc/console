# PLAN: the land queue lands faster on less CPU

Status: approved -- ASKED:2026-12-19T06:07Z (operator chose "All six, one plan, now" after the facts were checked against the queue log and the code)
Depends-On: no-dep -- every box edits code already on the branch; LS2 and LS5 wait on queue entry 2588 (the combined floor for mutually dependent leases) inside their own box lines
Owner: d778be9d
First-Seen: 2026-12-19
Updated: 2026-12-19
Priority: P1
Concurrency: parallel -- LS3, LS4, LS6 and LS7 own disjoint files and start together; LS2 and LS5 follow LS4 in the same writer
Owns: agent/plans/PLAN-land-queue-speed.md, .claude/commands/writers-now.md, scripts/ci-runner/verify-changed.ts, scripts/ci-runner/__tests__/verify-changed.test.ts, .ci/rediacc_ci/dev/land_queue.py, .ci/rediacc_ci/tests/test_dev_land_queue.py, .claude/hooks/stop/wl_landqueue.py, .claude/rediacc_hooks/tests/test_wl_landqueue.py, .claude/hooks/stop/wl_writersnow.py, .claude/rediacc_hooks/tests/test_wl_writersnow.py, scripts/dev/land_queue_stats.py, .ci/rediacc_ci/tests/test_dev_land_queue_stats.py

## Rulings

- ASKED:2026-12-19T06:07Z: all six fixes in one plan, started this session.
- A gate red on the branch tip is fixed directly in the main checkout at once, by the lead or a main-checkout writer, before other landing work; it never goes through a lease and the queue. The proof is the gate's own command at rc=0 on the tip.
- A trusted writer result never replaces the batch gate (`npm run ci:quick` after the picks); it replaces only the queue's per-lease floor, and only when the lease tree, its base and the floor flags are unchanged since the writer's run.
- No gate is loosened to make a lease land: a docs or image change is mapped to the gates that read it, never passed as vacuous.

## Context

Measured from `.git/rediacc-land-queue.jsonl` since 2026-12-18 (entries merged into another batch counted once): 55 batches, 25 of which landed at least one lease and 30 none; the 30 empty ones took 6.1 of 25.2 batch-hours; 42 leases landed, about 36 batch-minutes each. A batch ran for 25.2 of the roughly 31 hours, so the queue is busy, not idle.

Of 256 deferrals, 141 were open areas (a gate red on the tip, attributed to an area); 74 of those came from one area, plan:PLAN-chat-surface.md, and 39 from pkg:packages/cli. 53 were floor reds, 16 hand resolutions, 7 a dirty main checkout, 6 `Depends-On-Lease`. 93 distinct leases were deferred, 44 of them three or more times.

Verified in the code:
- The queue never reuses the writer's floor: a lease run writes no receipt (`.ci/rediacc_ci/dev/land_queue.py:35`, `:541`). The queue's floor runs `verify-changed --queue-floor`, which lifts the writer's 60-file pytest cap (`land_queue.py:1083`), with `FLOOR_WORKERS = granted_cores // 4` floors at once (`land_queue.py:161`).
- A docs page plus an SVG prints `verify: NOTHING RAN` with rc 1 (`scripts/ci-runner/verify-changed.ts:841`); a vacuous floor also defers (`land_queue.py:1297`), so the fix is a mapping, not a pass.
- The Stop hook names dirt, staged and hand-resolution deferrals, but "A lease deferred for an open area or a pick conflict is not named" (`.claude/hooks/stop/wl_landqueue.py:7`).
- Already present: a pick conflict is refreshed and retried once (`land_queue.py:2347`), a byte-identical rebased commit counts as reviewed (`land_queue.py:473`), an area release requeues up to `MAX_AREA_RELEASES = 3` times (`land_queue.py:100`), a lease depending on an unlanded lease is deferred before its floor (`land_queue.py:1469`). Nothing requeues a dependent lease when its dependency lands.
- No entry was closed as "drainer died" since 2026-12-18, so the drainer notice was dropped from this plan.

## Boxes

### Phase 1 -- red tips first, honest floors, a named backlog
Wire: none -- land-queue and Stop-hook tooling, nothing ships to a customer

- [x] LS1 [lead] Write the tip-red-first rule where the round reads it: one paragraph in `.claude/commands/writers-now.md` (section 2, before the wave) saying a gate red on the tip is fixed in the main checkout before the wave starts, with the gate's command as proof. Accept: `grep -n "red on the tip" .claude/commands/writers-now.md` prints the paragraph.
    (ticked) 2026-12-19T06:11:59Z by d778be9d: LS1 landed in 5d46eee0eb: .claude/commands/writers-now.md:148 opens section 2 with the tip-red-first rule; accept grep -n "red on the tip" .claude/commands/writers-now.md rc=0
- [x] LS4 [writer] verify-changed maps docs pages and image assets to the cheap gates that read them (the docs proofs, thumbnail coverage and the other docs gates whose traced `paths` or `lists` name them), so a docs-plus-SVG change runs those gates instead of printing NOTHING RAN. Owns: `scripts/ci-runner/verify-changed.ts`, `scripts/ci-runner/__tests__/verify-changed.test.ts`. Red first: a fixture change of one docs page and one SVG under `packages/www/public/img/docs-thumbs/` prints NOTHING RAN rc 1 before, and plans the docs gates after. Accept: `npx vitest run --no-file-parallelism scripts/ci-runner/__tests__/verify-changed.test.ts` rc=0.
    (ticked) 2026-12-19T06:16:12Z by d778be9d: LS4 landed in 852b5c2c23: scripts/ci-runner/verify-changed.ts patternGateReaders and floorReadersFor; the test file runs under tsx, not vitest (the box Accept named vitest): npx tsx scripts/ci-runner/__tests__/verify-changed.test.ts rc=0 at 852b5c2c23 with the four new rows passing; RED-FIRST the exact-name map planned no gate for a docs page plus a thumbnail
- [x] LS3 [writer] The Stop hook names every lease of this session the queue deferred for an open area or a pick conflict, grouped by blocker, one order block per group with the exact next command: an open area names the gate and "fix it in the main checkout"; a conflict names `./run.sh worktree refresh <id>`; a dependency names the lease it waits on. It blocks once the oldest such deferral is older than 30 minutes, advice before. Owns: `.claude/hooks/stop/wl_landqueue.py` and its test. Red first: a fixture queue log with an area deferral and a conflict deferral names neither before, names both after. Accept: `PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest -q .claude/rediacc_hooks/tests/test_wl_landqueue.py` rc=0.
    (ticked) 2026-12-19T06:31:06Z by d778be9d: LS3 landed in b06ccaa68b: .claude/hooks/stop/wl_landqueue.py check_setaside wired at .claude/hooks/stop/wl_checks.py worktree-unlanded; pytest .claude/rediacc_hooks/tests/test_wl_landqueue.py rc=0 (70 passed); a live reading names 22 set-aside leases in four groups
- [x] LS7 [writer] `scripts/dev/land_queue_stats.py` prints the queue metrics this plan is judged by, from `.git/rediacc-land-queue.jsonl` with merged entries counted once: real batches, batches landing nothing and their hours, batch-minutes per landed lease, deferrals by class, leases deferred three or more times, floor runs skipped by receipt, and minutes each area stayed open. `--since <ISO>` selects the window. Owns: `scripts/dev/land_queue_stats.py`, `.ci/rediacc_ci/tests/test_dev_land_queue_stats.py`. Red first: a fixture log where three entries merge into one batch must count one batch. Accept: `PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest -q .ci/rediacc_ci/tests/test_dev_land_queue_stats.py` rc=0.
    (ticked) 2026-12-19T06:18:58Z by d778be9d: LS7 landed in 5e30117e4d: scripts/dev/land_queue_stats.py; pytest .ci/rediacc_ci/tests/test_dev_land_queue_stats.py rc=0 (4 passed); the real log since 2026-12-18 prints 55 batches, 30 empty, 36.0 batch-minutes per landed lease

### Phase 2 -- trust an unchanged floor, requeue on landing, hold back new writers
Wire: none -- land-queue and round tooling, nothing ships to a customer

- [ ] LS2 [writer] Floor receipt. `verify-changed --queue-floor` run in a lease writes a receipt in the lease's git dir: HEAD tree, base commit, floor flags and the verdict. `floor_reds` skips the floor of a lease whose receipt is green and matches its current HEAD tree, base and flags, logs `floor: reused receipt <tree>`, and still runs the batch gate. A refresh, a new commit or other flags invalidate it. Writers run the queue's floor form before queueing. Starts after queue entry 2588 lands (it edits `land_queue.py`). Owns: `.ci/rediacc_ci/dev/land_queue.py`, `.ci/rediacc_ci/tests/test_dev_land_queue.py`, `scripts/ci-runner/verify-changed.ts`, `scripts/ci-runner/__tests__/verify-changed.test.ts`. Red first: a lease with a matching green receipt has its floor run before, skipped after; controls: a receipt for another tree, another base or other flags, and a red receipt, each still run the floor. Accept: `PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest -q .ci/rediacc_ci/tests/test_dev_land_queue.py` rc=0 and the verify-changed vitest rc=0.
- [ ] LS5 [writer] When a batch lands a lease, the drainer requeues every deferred lease whose `Depends-On-Lease` names it and that waits on nothing else, once per landing, as `_requeue_released` does for areas. Starts after LS2 in the same writer. Owns: `.ci/rediacc_ci/dev/land_queue.py`, `.ci/rediacc_ci/tests/test_dev_land_queue.py`. Red first: a fixture where lease B depends on A, A lands, and B stays deferred before, is requeued after; control: B depending on A and C with C unlanded is not requeued. Accept: the land-queue pytest rc=0.
- [ ] LS6 [writer] Back-pressure: while this session holds 20 or more deferred leases, the writers-now refill and the `ready-unstaffed` order staff deferral fixers (the grouped blockers of LS3) and offer no new code cluster; below 20 the refill is unchanged. Owns: `.claude/hooks/stop/wl_writersnow.py`, `.claude/rediacc_hooks/tests/test_wl_writersnow.py`, `.claude/commands/writers-now.md`. Red first: a fixture with 25 deferred leases and a startable cluster offers the cluster before, offers fixers and no cluster after; control: 5 deferred leases offers the cluster. Accept: `PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest -q .claude/rediacc_hooks/tests/test_wl_writersnow.py` rc=0.
- [ ] LS8 [lead] Measure: run `scripts/dev/land_queue_stats.py --since <the first landing of LS2>` after one day of landings and record, beside the baseline above (36 batch-minutes per landed lease, 30 of 55 batches empty, 141 area deferrals), the new numbers and the floor runs skipped by receipt. Accept: the numbers recorded in this plan's Context with the command and its rc.
