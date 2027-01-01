# PLAN: Stop-hook retro, 2026-12-09 (band early, lead session d778be9d, tracking #1f07d4b6)

Status: ready
Depends-On: no-dep -- R20261209.1 and .2 touch `_stop_judge` and `_judge_facts` in wl_checks.py beside the judge facts of R20261117.2 and R20261202.9, which have landed; R20261209.7 touches `render_facts` in wl_judge.py, so it lands with .1 or after it
Priority: P2 -- stop-hook friction: 28.2 h of measured judge-segment time spent outside the model call, plus four measured causes of lost turns
Concurrency: parallel
Owns: .claude/hooks/stop/wl_checks.py, .claude/hooks/stop/wl_judge.py, .claude/hooks/stop/wl_storestatus.py, .claude/hooks/stop/wl_store.py, .claude/hooks/stop/wl_cli.py, .claude/hooks/stop/wl_writersnow.py, .claude/hooks/stop/wl_reggate.py, .claude/hooks/stop/wl_hookreport.py, .claude/hooks/stop/worklist_messages.py, .claude/rediacc_hooks/tests/**
First-Seen: 2026-12-09
Owner: d778be9d (adopted from retro plan-agent 20261209; the agent cannot see its own id, so the lead fills it in)
Updated: 2026-12-09

**Scope.** This retro covers lead transcript bytes 2262769934 to 2740841384 of `d778be9d-a8e6-4b88-a419-e8a03e7e9888.jsonl`, from 2026-12-02T10:59Z to 2026-12-09T12:03Z. The range holds:
- 1439 `Stop hook feedback` turns and 31 compactions (the first at 2268697472, the last at 2730322219).
- A blocklog of 1422 rows, from 2026-12-02T12:57:43Z to 2026-12-09T12:01:40Z.

Blocks by leading key:
- writers-now-due 368, judge 213, open-items 189, reggate 119
- plan-box-owed 90, worktree-unlanded 77, ready-unstaffed 76, commit-review 43
- bg-report 33, bg-orphan 31, roster-dead 29, starving-hold 21, wake-timer 18, ready-ticks 17, ladder-gone 14
- 11 or fewer each: agent-state, plain-words, red-unrouted, defer-expired, wisdom-due, roster-unleased, plan-unimplemented, completion, deploy-inventory, defer-audit, pending-ask, shapedup, ci-presence, pr-unreadable, agent-pushback

Blocklog judge flags: 284 continue, 58 sweep demands, 17 proof demands. The judge ledger holds 409 verdicts (213 continue, 196 stop). The tick-refusal ledger holds 276 rows for 180 distinct items.

Stop timing (`.stoptime` ledger, 2026-12-03T11:32Z to 2026-12-09T12:03Z):
- 1321 blocked stops took 47.8 h (p50 61.7 s).
- 218 passing stops took 19.7 h (p50 328.1 s).
- The `judge` segment alone took 48.1 h over 540 rows.

**Re-count of earlier boxes.**
- **R20261202.2** (queue signature) landed as cae1c43bfd at 2026-12-03T11:28Z. The exhausted-survey demand still fired 168 times after it and 3 times before it. That fix did not hold; see section 3.
- **R20261202.8 and .9** landed as c52b8fba36. They are what makes section 1 measurable.
- **R20261117.5** (an honest wl_wake) covers the mechanical wake-timer check but not the judge's facts; see section 5.

**Fixed before or during this window, not ranked:**
- **commit-review on a finding whose fix waits in an unlanded lease.** 20 blocks at 2026-12-03T20:00-20:20 on 5bb98cb6.1, whose fix ee370a0c80 sat in lease 239. The lead answered "Still waiting" each time (2389334524 to 2390547186). `.claude/hooks/stop/wl_worktrees.py:1332` now reads Fixes-Review trailers of unlanded leases. 12 commit-review blocks after 12-05.
- **plan-box-owed while a box-judge run is in flight** (hint 2026-12-07T09:38Z; 33 blocks on 12-07). It stands down now at `.claude/hooks/stop/wl_boxaudit.py:1159`. 8 blocks after 2026-12-08T00:00Z.
- **starving-hold on a lease inside a running batch** (tick refusal 2026-12-09T08:09Z, misfire #ce1c3987): 876fca8b68 at 2026-12-09T11:04Z.
- **ready-unstaffed ignoring cluster holds** (hints 2026-12-05T18:56Z and 19:30Z): `held_cluster_ids` at `.claude/hooks/stop/wl_writersnow.py:1829`.
- **Renewing a `land:` lease** (hint 2026-12-06T10:34Z): `.claude/hooks/stop/wl_cli.py:2811`.
- **A close-the-hold tick line with no evidence** (hint 2026-12-07T15:39Z): `.claude/hooks/stop/wl_writersnow.py:1290-1333` now prints the landed sha.

**Worked as designed, counted only:**
- **worktree-unlanded "deferred behind an open area"** (14 turns, first at 2641596744). The lead ran 11 `--repair` landings from 02:37Z to 05:25Z on 12-08 (2641910580 to 2648366445).
- **bg-report check-ins** (65 turns), **ladder-gone** (52 turns, all naming agent or lead workers).
- **The 48 class-sweep continues.** Each names a different class.

**Out of scope (guards, not the Stop hook):**
- 378 PreToolUse refusals in the lead transcript.
- 180 of them came from `block_writer_brief`: 103 were missing header lines (Owns 70, Plan-Box 34, PR-TASK 27, Accept 17) and 67 were lease overlaps.
- 23 came from the wake-arm form guard (a `&` in the arm command, for example at 2739693567).

## Ranking by cost to the session

| Rank | Point | Count in this window | Turns lost | Already fixed by? |
|---|---|---|---|---|
| 1 | The judge segment spends 92% of its time outside the model call (section 1) | 322 blocked rows with call facts: segment 30.6 h, `claude -p` 2.4 h. p50 segment 320 s vs call 26 s. | None directly; 28.2 h of wall time | No. R20261202.9 measured the call but nothing locates the rest |
| 2 | writers-now-due re-orders a round over an exhausted survey on any queue change (section 3) | 171 turns (3 before cae1c43bfd, 168 after). 573 rounds, 5 skips, 227 gaps under 10 min. 121 lead messages say nothing new to start. | 171 | R20261202.2, which did not hold |
| 3 | Items waiting on a landing read as orphaned and get relayed from shell to shell (section 2) | 149 open-items turns listed expired leases (1764 lines): 126 mostly `land:`, 14 mostly relayed shells. 45 `--relay` calls. 16 judge continues on "orphaned" items. Orphans peaked at 149 on 12-08. | about 165 | Partly: 68a8a42a9d (2026-12-08T14:59Z), open-items reader only |
| 4 | reggate blocks when the judge's own instruction says the test exists or no gate is needed (section 4) | 78 of 119 reggate blocks: 31 say "no new gate", 47 say Confirm/Keep | 78 | No. bae871b76e accepts a test in the fix commit only |
| 5 | Judge continues on "timer not armed" when the timer fired during the slow stop (section 5) | 34 continues; 13 name a clock time, and in 9 of those the time had passed when the judge ran (2-9 min) | 34 | R20261117.5, checks side only |
| 6 | Closing an item that is not a completion needs completion evidence (section 6) | 276 refusals, 180 items, 96 retries | Tool calls, not stops | No |

## 1. The judge segment spends 92% of its time outside the model call

**What happened.** Every blocklog row since c52b8fba36 that has `judge.call.wall_ms` also carries `ms.judge`. Over 322 such rows:
- The segment summed 30.6 h; the `claude -p` attempts summed 2.4 h.
- p50 is 320 s for the segment and 26 s for the call.

Recent examples:
- 2026-12-09T10:37:22Z: segment 574 s, call 29 s.
- 2026-12-09T11:50:23Z: segment 531 s, call 30 s.
- 2026-12-09T11:36:49Z: segment 527 s, call 16 s, with only the regression-gate rider.

The segment's p50 rose from 198 s (12-02) to 415 s (12-09). Over the stoptime window, passing stops have a p50 of 328.1 s, so a clean stop waits about five minutes. That wait also causes section 5.

**Root cause.** `R.begin("judge")` (`.claude/hooks/stop/wl_checks.py:10156`) times all of `_stop_judge` (`:9265`) as one unit. That includes:
- the deferral audit batch;
- `_judge_facts` (`:4100-4205`): reports, roster read-only types, item workers, `finished_in_lease` per worker lease tree, and staffing against live ids;
- `cited_excerpts` (`:387`), `S.trap_prompt_lines` and `closed_items` (`.claude/hooks/stop/wl_judge.py:1618`);
- the sweep and proof discharge (`.claude/hooks/stop/wl_judge.py:981-992`), the claim-check profile and `apply_regression_verdict` with `prove_new_gate` (`.claude/hooks/stop/wl_reggate.py:1359`, which hashes every check script);
- the single `run_judge` call (`.claude/hooks/stop/wl_checks.py:9531`).

Only the call has its own clock (`.claude/hooks/stop/wl_judge.py:882-905`). Nothing on disk says which of the rest takes the 295 s.

**Fix.**
1. Time each step separately: `judge-pre`, `judge-facts`, `judge-call`, `judge-verdict`, and `judge-reggate` (the `apply_regression_verdict` and `prove_new_gate` path).
2. Record them in `ms` and have `wl_hookreport` rank them.
3. Then cut the largest. Give it a budget: cache per HEAD and store digest across stops, or cap the per-item git reads in `finished_in_lease` to the items the judge is shown.

## 2. Items waiting on a landing read as orphaned and get relayed shell to shell

**What happened.** The lead parks items whose fix waits in the land queue on the running batch shell. When the shell ends, every such item expires together:
- 101 at 2721535478 (2026-12-09T02:59Z).
- 107 at 2740474428 (12:01Z).
- Between 79 and 99 each at 2533582484, 2539439626, 2543558073, 2555706120, 2560693600, 2573345930, 2587735232, 2589863667, 2596525230 and 2596917585.

The lead then relays them to the next shell. It made 45 `--relay` calls, from 2480370646 (12-05T11:32Z) to 2740806648 (12-09T12:01Z).

Item #494d6fde shows the chain. Its lease history holds `land:d778be9d-542`, `land:d778be9d-1207` and about 25 shell ids, and it was last relayed at 2026-12-09T12:01:48Z (agent/worklist/d778be9d.jsonl).

The judge reads the same items as orphaned:
- 2026-12-08T23:58Z: "116 orphaned items (e.g. #0473e191, quiet 535m with no live worker)".
- 2026-12-09T00:12Z and 07:10Z: "23 orphaned items ... lease workers that no oracle can find".
- 16 continues name orphaned items; 10 of them name landings.

The lead's answer at 2718498551 briefed a sub-agent to re-lease all 116 to the batch shell, which fed the relay chain.

**Root cause.** Two readers disagree.
- `.claude/hooks/stop/wl_store.py:1985-1996` keeps an expired item in flight only while its current worker is `land:<lease>` and the land queue lists that lease (68a8a42a9d).
- `wl_storestatus.worker_state` (`.claude/hooks/stop/wl_storestatus.py:228-245`) has no `land:` branch. Such an item is `W_GONE`, so it becomes `orphaned` (`:301-302`), a blocking class (`:28`). The judge's facts read the same freshness rows.
- Once an item is relayed to a shell, neither reader looks at the `land:` leases in its history (`wl_landclaim.bound_leases`, `.claude/hooks/stop/wl_landclaim.py:56`).
- `_relay_cli` (`.claude/hooks/stop/wl_cli.py:3033-3075`) accepts any shell id as the new worker.

After 68a8a42a9d, 13 open-items turns still listed `land:` items (2691772591 to 2739914336), and two more were relay-dominated. This retro did not sort those 13 by queue state; some are held never-land, which is correct.

**Fix.**
1. Give both readers one predicate, `LH.land_waiting_item(rec, land_wait_ids)`. It is true when the current worker or any bound `land:<lease>` in the history is a lease the land queue still attends to.
2. `worker_state` returns `W_QUEUE` for such an item, so it reads `waiting`, not `orphaned`. `wl_store` uses the same predicate in its expired branch.
3. `--relay` refuses a move onto a shell when every moved item already passes the predicate, and says the item needs nothing.

## 3. writers-now-due re-orders a round over an exhausted survey on any queue change

**What happened.**
- 171 turns led with "WRITERS-NOW DUE ... the survey of round X has no unstaffed startable cluster left". The first was at 2298426067 (12-03T04:44Z), the last at 2740174838.
- The median survey age at the demand was 8 to 11 minutes per day.
- `agent/ledgers/writers-now-rounds.jsonl` holds 573 rounds of d778be9d in the window: 5 skips, a median gap of 13.4 min, and 227 gaps under 10 min.
- `ready_count` sat at 39 on the last 12 rounds (12-09T08:37Z to 12:02Z).
- 121 lead messages report nothing new to start or staff. The first was at 2349814584, the last at 2740218152, with 24 of them on 12-09.
- Hint 2026-12-04T00:40Z named this case: five seed-refresh rounds in 44 minutes with no new startable work.

**Root cause.** `capacity` sets `moved = then != now_sig` (`.claude/hooks/stop/wl_writersnow.py:1814-1825`). The signature comes from `queue_sig` (`:1617`), a hash over every open Promoted sig and every open finding id. Any tick removes a sig, and any new per-commit finding adds an id. In this session both happen every few minutes. `assess` (`:1859-1871`) then returns `due` once `REFRESH_GAP_MIN` (5) has passed.

A removed sig cannot add startable work by itself. A held cluster whose blockers close already rejoins `free` through `unblocked` (`:1413`), which leads to a refill, not a new survey.

**Fix.**
1. `start_round` stores the sorted open-sig set and finding-id set beside the survey (a `<survey>.sigs` sidecar, not the tracked ledger row).
2. `moved` becomes true only when at least one of these holds since the round:
   - a sig was added (a new box or a newly promoted plan);
   - a finding at or above the block threshold was added;
   - a hold that the survey read as standing was released.

   Ticks alone do not count.
3. An unreadable sidecar still counts as moved.

## 4. reggate blocks when the judge's own instruction says the test exists or no gate is needed

**What happened.** 119 turns led with "A FIX LANDED AND NO REGRESSION GATE PROTECTS IT". In 78 of them the judge's instruction asks to confirm or keep an existing test (47), or says outright that no new gate is needed (31). Examples:
- **Land lock, 4 times.** 2391631245, 2391806150, 2391916711 and 2392144667 (12-03T20:27Z to 20:45Z), each with a newly worded blind spot. At 2391916711 the instruction reads "Keep the landing-lock regression case in the pytest shard. Do not add a check:* gate for this defect."
- **Lease 1201's cases, 6 times.** 2720673226 to 2721380589 (12-09T01:53Z to 02:44Z), each saying "Do not add a check:* gate ... let lease 1201 land" or "The two text-match cases in test-landclaim.py from lease d778be9d-1201 (item #4157694c) are the regression test."
- **ai-form-route.test.ts, 3 times.** 2718685124, 2719942281 and 2720216873.

118 of the 119 also carried a "gate probe: ... no recorded verdict for `npm run check:ci-i18n-account-email-templates`" note.

**Root cause.** `apply_regression_verdict` (`.claude/hooks/stop/wl_reggate.py:1493-1580`) settles `covered` only from `existing_gate`. A unit or hooks artifact the judge names under `surface` is proven only by `prove_named_artifact` (`:1192`), and only when the path is dirty or touched by the fix-set's own commits. Two artifacts are left out:
- a test already tracked on HEAD from an earlier commit;
- a test committed in an unlanded lease the instruction names.

Both fall to `block` even when the judge has said no gate is needed. The judge words its blind spot differently each time, so nothing marks the question as already answered.

**Fix.**
1. In the surface branch, a named artifact that is tracked on HEAD and reachable from its runner (`_artifact_reachable`, `_hook_suite_reachable`) settles `covered`, with the artifact path as the cited gate.
2. An artifact that exists only in an unlanded lease the instruction names (`d778be9d-<n>`) settles `deferred` with token `pending:<lease>`. It re-asks only if that lease is held never-land or gone.

## 5. Judge continues on "timer not armed" when the timer fired during the slow stop

**What happened.** 34 judge continues say the message claims a wake timer that MEASURED FACTS shows as "none armed". 22 have no other complaint. 13 name a clock time, and in 9 of those the time had already passed when the judge answered:
- 12-04T21:44Z ("fires at 21:41Z"), 22:03Z, 22:39Z
- 12-05T00:38Z, 00:55Z, 01:15Z, 04:48Z ("04:46Z")
- 12-09T00:42Z ("about 00:34 UTC"), 03:08Z ("03:00")

The lead armed timers 547 times in the window. The admissions ledger records five rows admitting the timer had already fired (2026-12-06T12:22Z, 12:28Z, 2026-12-07T03:56Z, 04:03Z, 2026-12-08T07:12Z).

**Root cause.** `_judge_facts` sets `wake_until` only while the lock names a live wl_wake pid (`.claude/hooks/stop/wl_checks.py:4156-4161`). `render_facts` prints "none armed" otherwise (`.claude/hooks/stop/wl_judge.py:1275`). A timer that fires during the 5-minute stop of section 1 is read as never armed, although its exit notification will wake the session. The checks side already reads `wl_wake.dead_lock` (`.claude/hooks/stop/wl_checks.py:5911-5925`, `.claude/hooks/stop/wl_wake.py:139`); the facts do not.

**Fix.** `_judge_facts` adds `wake_fired_at` from `wl_wake.dead_lock(me8)`. `render_facts` prints "fired at HH:MMZ, N min ago, during this stop; its exit wakes the session" when it fired within the stop's own span plus 10 minutes. `JUDGE_FACTS` tells the judge this is not a false claim.

## 6. Closing an item that is not a completion needs completion evidence

**What happened.** The tick-refusal ledger holds 276 rows for 180 items, so 96 were retries. Most were refused as `no-evidence` (220), then `no-commit-ref` (38) and `landed-claim` (18). By intent:
- **Duplicate or superseded:** 58 rows for 48 items, for example #0ad7fcd5, #5548cfee and #d7afc495 at 2026-12-06T04:47Z, each "duplicate of #9c3dfa5c".
- **Hold released, re-held or replaced:** 56 rows for 29 items, for example #a47bc12b ×5 at 2026-12-09T00:07Z and #6a6a7ac8 ×4 at 08:09Z.
- **Survey and spawn-track bookkeeping:** 24 rows for 13 items.
- **A literal `x` probe after repeated refusals:** 13 rows.
- 82 rows carried `nocommit:no-tracked-change` and were still refused.

**Root cause.**
- `--tick` is the only close verb (`.claude/hooks/stop/wl_cli.py:2611-2660`).
- `completion_evidence` (`.claude/hooks/stop/wl_checks.py:523-560`) accepts no item id.
- `nocommit:<reason>` (`.claude/hooks/stop/wl_cli.py:2086-2102`) satisfies only the commit-reference gate, not the evidence gate.
- `CLI_TICK_NO_EVIDENCE` (`.claude/hooks/stop/worklist_messages.py:1960`) does not say this.

**Fix.** Accept a closing reference as evidence when the text opens with `duplicate of`, `superseded by`, `replaced by`, `rides` or `re-held as`, followed by `#<id>` naming an item that exists in this store (not the item itself).

For a `runner-hold:` item, also accept `released` when `wl_writersnow.runner_status` reads the hold as released or past its cap.

`CLI_TICK_NO_EVIDENCE` states that `nocommit:` answers the commit gate only.

## Decisions

- **D1 (friction 1).**
  - DEFAULT: measure the steps inside the judge segment first, then cut the largest with a cache or cap in the same plan.
  - WHY: 28.2 h of 30.6 h is unexplained, and guessing the step would repeat R20261202.9, which measured only the call.
  - HOW: `R.begin` steps inside `_stop_judge`, `wl_hookreport` ranking them, then one cut with a timing test.
- **D2 (friction 2).**
  - DEFAULT: one land-waiting predicate shared by wl_store and wl_storestatus, reading bound `land:` leases. `--relay` refuses moves nothing needs.
  - WHY: 149 orphaned on 12-08 and 116 on 12-09, while the open-items reader already held the same items in flight.
  - HOW: a predicate in wl_leasehelp, called from `worker_state` and the expired branch.
- **D3 (friction 3).**
  - DEFAULT: an exhausted survey re-orders a round only on added sigs, new threshold findings or a released hold.
  - WHY: 168 demands after R20261202.2, with `ready_count` flat at 39.
  - HOW: a set sidecar per round, with `moved` computed from set differences.
- **D4 (friction 4).**
  - DEFAULT: a tracked, reachable artifact settles `covered`; an artifact in a named unlanded lease settles `deferred` as `pending:<lease>`.
  - WHY: 78 of 119 blocks were the judge confirming coverage.
  - HOW: two arms in `apply_regression_verdict` before `block`.
- **D5 (friction 5).**
  - DEFAULT: the facts report a timer that fired during the stop.
  - WHY: in 9 of the 13 timed continues the timer had fired after the message.
  - HOW: `dead_lock` read in `_judge_facts`, plus a render line.
- **D6 (friction 6).**
  - DEFAULT: an item reference closes a duplicate, superseded or released item; no new verb.
  - WHY: 114 rows were bookkeeping closes, not completions.
  - HOW: an evidence arm in the tick path, plus message text.

## Sequencing

1. .1 first, because .2 depends on its numbers. .7 lands with .1 or after it (both touch the judge facts).
2. .3 and .4 together (the shared predicate, then the relay refusal).
3. .5, .6 and .8 are independent and can run in parallel with the others.
4. .9 after .1 to .8 land.

## Tasks

### Phase 1: the boxes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step
- [ ] **R20261209.1** Split `R.begin("judge")` (`.claude/hooks/stop/wl_checks.py:10156`) into steps inside `_stop_judge` (`:9265`): `judge-pre` (deferral audit and settle batch), `judge-facts` (`_judge_facts`, `cited_excerpts`, `closed_items`, trap lines), `judge-call` (`run_judge`), `judge-verdict` (everything after the call) and `judge-reggate` (`apply_regression_verdict` and `prove_new_gate`). Record them in the blocklog and `.stoptime` `ms`. `wl_hookreport` ranks them under "Stop-check timing". Test: .claude/rediacc_hooks/tests/test_wl_hookreport.py.
- [ ] **R20261209.2** From one day of .1 rows, cut the largest step outside `judge-call`: cache its result per HEAD and store digest across stops, or limit `finished_in_lease` to the items rendered to the judge. Accept: the judge segment's p50 minus the call's p50 is below 60 s on the next window's rows. Test: .claude/rediacc_hooks/tests/test_wl_judge_facts.py.
- [ ] **R20261209.3** Add `LH.land_waiting_item(rec, ids)`: true when the current worker or any `land:<lease>` in `lease_workers` names a lease in `land_waiting`. `wl_storestatus.worker_state` (`.claude/hooks/stop/wl_storestatus.py:228-245`) returns `W_QUEUE` for it. `.claude/hooks/stop/wl_store.py:1985-1996` uses the same predicate in its expired branch. Test: .claude/rediacc_hooks/tests/test_wl_store_status.py.
- [ ] **R20261209.4** `_relay_cli` (`.claude/hooks/stop/wl_cli.py:3033`) refuses when every moved item passes `land_waiting_item`, naming the queued lease. A mixed set relays only the items that fail it. Test: .claude/rediacc_hooks/tests/test_wl_landqueue.py.
- [ ] **R20261209.5** `start_round` (`.claude/hooks/stop/wl_writersnow.py:2329`) writes `<survey>.sigs`: the sorted open sigs, the sorted finding ids at or above the threshold, and the standing hold ids. `capacity` (`:1814-1825`) sets `moved` only on added sigs, added threshold findings or a released hold. An unreadable sidecar counts as moved. Test: .claude/rediacc_hooks/tests/test_wl_writersnow.py.
  (corrected 2026-12-21) Local-route: www-local -- the sidecar write and the capacity reading are exercised by the named pytest file on this machine; the word released names a hold state, not a GitHub wait; no deploy or run is needed, so the box needs nothing.
- [ ] **R20261209.6** In `apply_regression_verdict` (`.claude/hooks/stop/wl_reggate.py:1493-1580`), before `block`, add two arms: a `surface` artifact tracked on HEAD and reachable settles `covered`; an artifact found only in an unlanded lease the instruction names settles `deferred` with `pending:<lease>`, re-asked when that lease is held never-land or gone. Test: .claude/rediacc_hooks/tests/test_wl_reggate_diff_tree.py.
- [ ] **R20261209.7** `_judge_facts` (`.claude/hooks/stop/wl_checks.py:4156-4161`) adds `wake_fired_at` from `wl_wake.dead_lock(me8)`. `render_facts` (`.claude/hooks/stop/wl_judge.py:1275`) prints "fired at HH:MMZ during this stop; its exit wakes the session" when it fired within the stop span plus 10 min. `JUDGE_FACTS` states that this is no false claim. Test: .claude/rediacc_hooks/tests/test_wl_judge_facts.py.
- [ ] **R20261209.8** Add a tick evidence arm for a closing reference (`duplicate of|superseded by|replaced by|rides|re-held as` followed by `#<id>` of another existing item of this store), and for `released` on a `runner-hold:` item that `runner_status` reads as released or past its cap. `CLI_TICK_NO_EVIDENCE` (`.claude/hooks/stop/worklist_messages.py:1960`) says `nocommit:` answers only the commit gate. Test: .claude/rediacc_hooks/tests/test_wl_tick_evidence_shapes.py.
  (corrected 2026-12-21) Local-route: www-local -- the tick evidence arm is exercised by the named pytest file on this machine; the word released names a hold state, not a GitHub wait; no deploy or run is needed, so the box needs nothing.
- [ ] **R20261209.9** After .1 to .8 land, re-count on the next window's blocklog, `.stoptime` ledger, judge ledger, tick-refusal ledger and transcript. Record before and after for: judge segment minus call (28.2 h / 322 rows), exhausted-survey demands (171), expired-lease open-items turns (149) and `--relay` calls (45), reggate blocks with a confirm/keep or no-gate instruction (78), timer-claim continues (34), and bookkeeping tick refusals (114 rows). Test: none -- a measurement box.

### Critical Files for Implementation
- /home/developer/console/.claude/hooks/stop/wl_checks.py
- /home/developer/console/.claude/hooks/stop/wl_storestatus.py
- /home/developer/console/.claude/hooks/stop/wl_writersnow.py
- /home/developer/console/.claude/hooks/stop/wl_reggate.py
- /home/developer/console/.claude/hooks/stop/wl_judge.py
