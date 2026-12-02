Status: ready
Depends-On: no-dep -- the stop-hook retro fixes stand alone; R20261202.3 touches wl_judge.py beside R20261117.2-.4 and R20261125.5, so it lands after them or in the same writer
Priority: P2 -- stop-hook friction, five measured causes of lost turns
Concurrency: parallel
Owns: .claude/hooks/stop/wl_roster.py, .claude/hooks/stop/wl_stuckshell.py, .claude/hooks/stop/wl_writersnow.py, .claude/hooks/stop/wl_proofcheck.py, .claude/hooks/stop/wl_cli.py, .claude/hooks/stop/wl_checks.py, .claude/hooks/stop/worklist_messages.py, .claude/rediacc_hooks/tests/**
First-Seen: 2026-12-02
Owner: d778be9d (adopted from retro plan-agent 20261202)
Updated: 2026-12-02

# PLAN: Stop-hook retro, 2026-12-02 (band late, lead session d778be9d, tracking #25361ac0)

**Scope.** This retro covers lead transcript bytes 1918359412 to 2248460275 of `d778be9d-a8e6-4b88-a419-e8a03e7e9888.jsonl`, from 2026-11-25T02:07Z to 2026-12-01T21:28Z.

The transcript holds 401 user turns that carry `Stop hook feedback`. The blocklog holds 377 rows, from 2026-11-25T15:06:55Z to 2026-12-01T21:28:45Z. It starts 13 h after the transcript range does, so the transcript is the source for counts before 15:06Z.

Blocks led, from the blocklog:
- judge 80 (judge flags: 82 continue, 26 sweep demands, 17 proof demands)
- writers-now-due 74, roster-dead 47, worktree-unlanded 44
- bg-orphan 29, wake-timer 20, stuck-shell 14, commit-review 13, plan-box-owed 13
- roster-unleased 10, open-items 7, bg-report 6, unread-reports 5
- wisdom-due 3, defer-expired 3, defer-audit 2, ci-red 2
- agent-state 1, agent-pushback 1, loop-next 1, reggate 1, plan-unimplemented 1

By day: 11-25 49, 11-26 170, 11-27 86, 11-28 11, 11-29 30, 11-30 15, 12-01 16.

The transcript feedback headers, grouped:
- LEASED TO A FINISHED WORKER 85
- the judge 84
- OPEN PER-COMMIT REVIEW 32
- BACKGROUND SHELL(S) ... NEED KILLING 23
- WRITERS-NOW DUE 39, REFILL 10, STAFF RUNNERS 2
- NO WAKE-UP TIMER 22 on background tasks, 7 on armed actions, 2 more
- UNLEASED WRITER 14, STUCK SHELL-WAITER 14, UNLANDED LEASE 14
- PURE BACKGROUND WAIT check-in 10

Other ledgers in the window:
- 150 refused `--tick` calls (91 no-evidence, 59 no-commit-ref)
- the 40 hint proposals and 19 admissions the brief lists

**Re-count of the R20261125 boxes (input for R20261125.6, not a tick):**
- agent-state: 1 led block (11-26), against 14. The fix held.
- writers-now-due "survey never written": 0 stop turns, against 5. The fix held.
- `COMMIT DID NOT LAND`: the R20261125.4 notice fired on at least 5 distinct HEADs (bfda44df6f, b88c630863, ef5c5818fc, e98456d7ab, 9ba3c0c140). It works.
- The judge's AskUserQuestion demand while away recurred once: judge ledger ts 1795726947 (2026-11-26T21:02Z, offset 2029941006, hint 2026-11-26T21:02:49Z). R20261125.5 is still open; this does not re-propose it.

**Fixed before or during this window, not re-ranked:**
- **bg-orphan and stuck-shell ordering kills of real work** (hints 2026-11-26T11:43Z and 12:31Z; the cf_retire verify blocked 3 times at 11:43-11:44Z, offsets 1994055134 to 1994230313).
  - `wl_bgsweep.live_command` and the live-work rule in `wl_stuckshell.py:12` (2026-11-26) now report such a shell instead of killing it.
  - stuck-shell led no block after 2026-11-26T13:18Z (offset 1998888252).
  - The bg-orphan blocks after 11-29 (2123375784 to 2237474436) are duplicate or stale wait loops and a shell starved on stdin. Each one named a real leftover.
- **worktree-unlanded on a staged index another agent left** (hint 2026-11-25T17:32Z). `N_WORKTREE_STAGED` (`.claude/hooks/stop/wl_checks.py:3230-3240`) covers it.
- **worktree-unlanded on a lease held on purpose** (hints 2026-11-26T04:18Z, 2026-11-27T06:30Z).
  - An armed action holds it now (`N_WORKTREE_ARMED`, `:3260`).
  - No hold is needed for a running ci:quick, because ci:quick judges a kept clone (`.claude/hooks/stop/wl_judge.py:895`).
  - No unlanded block fired after 2026-11-29T19:17Z (offset 2142696940).
- **writers-now ignoring review clusters** (hints 2026-11-26T16:21Z, 17:38Z): f6904b91b9. **Runners before surveys** (hint 2026-11-27T03:28Z): 523fade871.

**Already covered by open boxes, not re-proposed:**
- **The judge orders work on a held landing or a leased Plan agent** (hints 2026-11-26T05:57Z, 09:22Z): R20261117.2 and .3.
- **The judge demands AskUserQuestion while away** (1 recurrence): R20261125.5.
- **Wake-timer blocks on background tasks** (22 turns): R20261117.5.
- **Unread reports** (7 turns, the last two on 12-01, 2239405542 and 2242020947): R20261122.2.
- **roster-dead on workers that really finished** (101 of 122 roster-dead turns): the duty works. R20261122.1 covers the `worker:lead` re-lease.

**Counted from the ledger only.** The transcript text for these was not read, so nothing is claimed about whether they were correct:
- plan-box-owed 13
- roster-unleased 10
- open-items 7
- bg-report 6
- the 17 class-sweep demands, which name distinct classes

## Ranking by cost to the session

| Rank | Point | Count in this window | Turns lost | Already fixed by? |
|---|---|---|---|---|
| 1 | roster-dead calls a writer finished while the harness says it waits on its own background work | 21 of 122 roster-dead turns. The named agent's last task notification read "is waiting on its own background work". Offsets 1933954849 to 2215629215 (list in section 1). | 21 stop turns, 4 hint proposals (2026-11-25T14:34Z, 16:44Z; 2026-11-26T06:34Z; 2026-11-30T20:20Z), and workarounds: 3 resumes that woke a live agent (1996276134, 1996415290, 2201898442), a lease moved onto the raw shell (1996513441), a lease released on live work (2202040659) | no |
| 2 | writers-now-due orders a new round when the survey has no free cluster and HEAD moved, even though no box moved | 14 turns after 2cf59e2de2 landed (11-26T23:11Z), 2038661789 to 2045451994 plus 2055014444 and 2055532593. All read "no unstaffed startable cluster left" over 347 open boxes. | 14 stop turns and 11 survey rounds (93c8cfaf to 9c9012ed, then 304249b5 and 85922b20) that re-sorted the same 347 boxes | Partly: 2cf59e2de2 added the movement test, but any HEAD commit counts as movement |
| 3 | A proof demand is discharged only by `shape_cluster_diff`, so the proof the judge itself ordered never discharges it | 10 proof-demand turns. 7 were on generator output. 2 re-demands came after the ordered proof ran: 1967202567 and 2028076048. | 2 re-demand turns, plus a third search-index pass and a fresh regeneration commit (1967244225 to 1967335471) | no |
| 4 | `--tick` refuses a real bare sha and an empty `commit:` with the same generic text | 59 no-commit-ref refusals: 37 carry a bare 7-40 hex token with no `commit:`, and 19 carry `commit:` with nothing after it. 29 items were refused more than once, 51 extra calls in all. | 51 repeated tick calls, for example 5 in a row at 2026-11-30T10:17:07Z to 10:17:11Z | no |
| 5 | The wake-timer floor for a time-only armed action far in the future orders the default 30-minute timer | 7 turns of "NO WAKE-UP TIMER: N armed action(s)", 1926257835 to 2160466423. Hint 2026-11-29T16:53Z: a NOT-BEFORE 2 days away (#0f42f15e). | A paused session woke every 30 min instead of every 110 min | no |

## 1. A writer that waits on its own background work is called finished

**What happened.**
- **Method.** The window was streamed once. For each agent, the state of its newest `<task-notification>` summary was tracked. Each LEASED TO A FINISHED WORKER turn was checked against it. 21 of 122 named an agent whose newest notice read "is waiting on its own background work":
  - 1933954849 (aa25dc05)
  - 1940571004, 1940749909, 1940845210, 1940890126 (a80a1873, a vm:check past 45 min, hint 2026-11-25T16:41Z)
  - 1977311648 (ae9b56c0)
  - 1991885054, 1996230489, 1996467130, 1997548227, 1997906746, 1998477893, 1998512729, 1999424311 (a43686e7, the 3-hour cf_retire sha256 verify)
  - 2069324081 (a6590f36), 2069961458 (a8050667), 2071494444 (a7e08a6e)
  - 2201858722, 2201921540, 2202003867 (a6e98417, the tutorial recorder's Monitor bd1e8o2cc)
  - 2215629215 (afd2cdaa)
- At 2201956363 the lead read the recorder as alive and progressing, and filed hint 2026-11-30T20:20Z (2201984719). It then released the lease anyway to clear the block (2202040659).
- At 1996513441 the lead leased #66f4558b to the raw shell bxhnqm2th, because the agent that owned the shell kept reading dead.

**Root cause.** There are two gaps on the roster's liveness path. Neither is on the TaskStop path, where 2026-11-26 already fixed the same thing.
- `wl_roster.shell_waiters` (`.claude/hooks/stop/wl_roster.py:680-693`) drops every waiter that `wl_stuckshell.classify` calls stuck. `classify` (`.claude/hooks/stop/wl_stuckshell.py:104-105`) marks a waiter stuck once its shell is older than `STUCK_SHELL_MIN = 45` (`:25`), whatever runs under it. The live-work exemption (`:210`, `wl_bgsweep.live_command`) covers only the stuck-shell block's TaskStop rows. The roster never got it, so a 3-hour verify and a 60-minute vm:check read as finished workers.
- `armed_shells` finds launches only through `_ARMED = rb'"backgroundTaskId":"..."'` (`.claude/hooks/stop/wl_roster.py:725`). A Monitor tool result records `"taskId":"<id>"` instead. Measured: `subagents/agent-a6e98417ac80ef823.jsonl` holds 16 Monitor calls and `"taskId":"bd1e8o2cc"`, with no `backgroundTaskId` for it. So an agent that waits on a Monitor never becomes a waiter.
- The harness says it outright: "This agent stopped with background work of its own still running" (for example at 1918697800). `grep -rn "own background work" .claude/hooks .claude/rediacc_hooks` is empty, so no check reads that sentence.

**Fix.**
- **(a)** `classify` takes a `live(sid)` predicate. The caller passes the `wl_bgsweep.live_command` lookup that wl_stuckshell already builds (`:134-154`). A runtime-stuck waiter whose shell has a working descendant stays a waiter. The report reason is unchanged.
- **(b)** `_ARMED` also matches `"taskId":"<id>"` on a Monitor tool result. `shell_ended` and the `<task-id>` notification test stay as they are.
- **(c)** Add one harness-sourced rule. An agent whose newest `<task-notification>` in the lead transcript says "is waiting on its own background work" counts as a waiter while all of these hold:
  - its transcript moved within `WAIT_HORIZON_MIN`;
  - it still holds an armed task whose stream has not ended;
  - no later notification for it says completed.

## 2. writers-now-due counts unrelated landings as movement

**What happened.**
- 2cf59e2de2 (11-26T23:11Z) gated the "exhausted survey" refresh on `moved`.
- From 23:29Z to 02:39Z, 12 turns still ordered a new round, and 2 more followed at 05:13Z and 05:26Z. Every one read "the survey of round X has no unstaffed startable cluster left", and every one cited 347 open boxes.
- The 11 rounds those turns started (93c8cfaf, 3895c688, 96d9bbf5, 6d36f359, 6b277f00, 6d7ed409, 128bd151, a8591bb1, 0e042e61, 58f25f12, 9c9012ed) all reported the same 347 boxes.
- The same window carried 30+ real landings (`git log 2026-11-26T23:05..2026-11-27T02:45`): renet and account lease landings, cli fixes, pin bumps. None of them ticked or added a Promoted box.

**Root cause.** `facts["moved"] = facts["ticked"] > 0 or landed is None or landed > mtime` (`.claude/hooks/stop/wl_writersnow.py:815-816`). Any HEAD commit newer than the survey file is movement. Hint 2026-11-27T02:14Z blamed record-only commits. The measured window shows code landings that do not touch the queue have the same effect. Hint 2026-11-26T21:33Z already showed rounds 54 to 56 producing byte-identical 349-box classifications.

**Fix.**
- `start_round` (`:1185`) writes `open_sig` into the round row: a sha256 over the sorted open-box sigs of the Promoted queue plus the sorted ids of open review findings.
- `moved` becomes `ticked > 0 or open_sig != current or open_sig is unknown`.
- Drop the HEAD-time test, which is then redundant: a landing that brings new findings changes the finding-id half of the signature.

## 3. The judge's ordered proof cannot discharge its own demand

**What happened.**
- **11-26T02:51Z (1963609883).** "Run check:ci-search-index ... compare its entry count ... report the per-locale counts." The lead ran a keyed comparison over the 14 files (1963758791) and recorded the result on #19f13581 (1963782179).
- **03:51Z (1967202567).** The same demand returned, carried forward. The lead re-ran the gate, regenerated and committed again (1967244225 to 1967335471).
- **19:57Z (2026379725).** "Parse each locale JSON at 53cfa40^ and at 53cfa40 ...". The lead ran exactly that (2026415037) and ticked a proof item (2026543568). At 20:29Z (2028076048) the same demand returned.
- 7 of the 10 demands concern generator output: 20:04Z, 02:51Z, 03:51Z, 10:19Z, 19:57Z, 20:29Z and 21:31Z (offsets 1952939086, 1963609883, 1967202567, 1988730123, 2026379725, 2028076048, 2033278237).

**Root cause.**
- `proof_evidenced` (`.claude/hooks/stop/wl_proofcheck.py:181-193`) discharges a carried demand only for a later Bash call that matches `PROOF_TOOL_RE = shape[-_]cluster[-_]diff` (`:147`) on a scope path (`_runs_proof_on`, `:164-178`).
- The judge's `instruction` field (`enforce`, `:248-268`) is free to order a different proof, and both times it did. A worklist note or tick that records the proof is never read.

**Fix.**
- `enforce` stores the instruction's runnable command words in the demand: the gate name for `--only <gate>` or `check:<x>`, and the paths it names.
- `proof_evidenced` accepts either of these, as well as `shape_cluster_diff`:
  - a later Bash call whose command runs that gate or names a scope path with a `git show <rev>:` read, and whose result came back;
  - a worklist `--update` or `--tick` after `since` whose text starts with `PROOF` and names a scope path.

## 4. `--tick` refuses a real bare sha and an empty `commit:` without saying why

**What happened.**
- 37 of 59 no-commit-ref refusals carried a bare hex token. Example: 2026-11-30T10:17:07Z, `#4066ff1c "U2+U7 landed 1c8e3f96; both gates rc=0"`, then four more items in the next 4 s, each refused.
- 19 carried `commit:` followed by nothing: a shell variable that was empty. Examples are 2026-11-26T06:30Z (3 items, 6 refusals) and 2026-11-26T18:05:45Z.
- 29 items were refused more than once, 51 extra calls in all.
- `completion_evidence` already accepts a bare hex that names a real object (`.claude/hooks/stop/wl_checks.py:519-534`). The commit-reference gate is the one that refuses it.

**Root cause.**
- `commit_ref_problem` (`.claude/hooks/stop/wl_cli.py:1704-1743`) reads only `COMMIT_REF_RE = commit:([0-9a-f]{7,40})` (`:1659`). A bare sha, or `commit:` with no hex, falls to `("missing", "")`.
- The refusal text does not say whether a `commit:` token was seen.

**Fix.**
- When no `commit:<sha>` matches, try each bare 7-40 hex token through `_commit_ref_landed` (`:1759`), across the same repo list. Use at most `EVIDENCE_CANDIDATES` tokens, longest first, the same as `completion_evidence`. The first landed one counts as the reference. A real but unlanded sha, or an unknown one, still refuses as today. A token that is not a commit (for example a Cloudflare token id) never passes.
- A `commit:` with no hex after it gets its own detail: "commit: with no sha after it (an empty shell variable?)".

## 5. A time-only arm far in the future gets the 30-minute timer

**What happened.**
- 7 turns of "NO WAKE-UP TIMER: N armed action(s)" (first at 1926257835, last at 2160466423).
- Hint 2026-11-29T16:53Z: #0f42f15e's NOT-BEFORE was 2026-12-01T00:00Z. The printed timer was the default, so the paused session woke every 30 min for two days.

**Root cause.** The arms branch (`.claude/hooks/stop/wl_checks.py:5117-5129`) prints `wl_wake.arm_command(me8)` with no minutes. That falls back to `WAKE_DEFAULT_MIN = 30`, or the writers-now gap (`.claude/hooks/stop/wl_wake.py:28`, `:146`). The earliest trigger time is ignored.

**Fix.**
- When every unfired arm has only time triggers and no background task is live, print `arm_command(me8, clamp(minutes_to_earliest_trigger, 1, WAKE_MAX_MIN))`. `WAKE_MAX_MIN` is 110 (`:30`).
- The label shows the trigger time.

## Decisions

- **D1 (friction 1).**
  - DEFAULT: reuse the live-work rule and read the harness notice. No new lease state.
  - WHY: 21 blocks named agents doing real work. The kill-side fix already proves the descendant test (`wl_stuckshell.py:210`).
  - HOW: a `live` predicate passed into `classify`, `taskId` added to `_ARMED`, and the notice rule in `armed_waiters`.
- **D2 (friction 2).**
  - DEFAULT: the queue signature replaces HEAD time.
  - WHY: 11 rounds re-sorted 347 unchanged boxes while HEAD moved on every one.
  - HOW: `open_sig` in the round row, compared in `capacity`.
- **D3 (friction 3).**
  - DEFAULT: the judge's own instruction, or a recorded `PROOF` note, discharges the demand.
  - WHY: both re-demands came after the ordered proof ran.
  - HOW: `enforce` keeps the instruction's command words, and `proof_evidenced` widens.
- **D4 (friction 4).**
  - DEFAULT: a landed bare sha counts. An empty `commit:` gets a named detail.
  - WHY: the landing proof is what matters, and the prefix only adds refusals.
  - HOW: a fallback inside `commit_ref_problem`, using the existing `_commit_ref_landed`.
- **D5 (friction 5).**
  - DEFAULT: size the timer to the trigger, capped at 110 min.
  - WHY: a session that cannot act before the trigger only pays for wake-ups.
  - HOW: pass minutes in the arms branch.

## Sequencing

1. R20261202.1 (wl_roster.py, wl_stuckshell.py) and R20261202.4 (wl_cli.py) first. They touch disjoint files and remove the most turns.
2. R20261202.2 (wl_writersnow.py) and R20261202.5 (wl_checks.py arms branch) are independent.
3. R20261202.3 (wl_proofcheck.py) lands after R20261117.2-.4 and R20261125.5, or in the same writer, because all of them touch the judge settle path.
4. R20261202.6 runs after .1 to .5 land.

## Tasks

- [ ] **R20261202.1** Three changes to roster liveness:
  - `wl_stuckshell.classify` (`.claude/hooks/stop/wl_stuckshell.py:89-106`) takes `live(sid)` and keeps a runtime-stuck waiter whose shell has a `wl_bgsweep.live_command` descendant. `wl_roster.shell_waiters` (`.claude/hooks/stop/wl_roster.py:680-693`) passes it.
  - `_ARMED` (`:725`) also matches `"taskId":"<id>"`.
  - `armed_waiters` (`:696-722`) counts an agent whose newest lead-transcript task notification says "is waiting on its own background work" while it holds an armed task whose stream has not ended.

  Fixtures:
  - a waiter 60 min into a shell whose child is `python3 -m rediacc_ci.housekeeping.cf_retire archive` is live;
  - the same shell with only `sleep` under it is stuck;
  - a subagent transcript with a Monitor `"taskId":"bd1e8o2cc"` and no notification is a waiter;
  - the same transcript with `<task-id>bd1e8o2cc</task-id>` after it is not;
  - the waiting notice with an ended stream is not a waiter.

  Test: .claude/rediacc_hooks/tests/test_wl_waiter_controls.py.
- [ ] **R20261202.2** `start_round` (`.claude/hooks/stop/wl_writersnow.py:1185`) records `open_sig`, a sha256 over the sorted open Promoted sigs plus the open review-finding ids. `capacity` (`:815-816`) sets `moved = ticked > 0 or sig unknown or sig changed` and drops the HEAD-time test.

  Fixtures:
  - a survey 10 min old with no free cluster, 0 ticks, a newer HEAD commit and an unchanged sig: not due;
  - the same with one new open finding: due;
  - a round row without `open_sig`: due (unknown counts as moved).

  Test: .claude/rediacc_hooks/tests/test_wl_writersnow.py.
- [ ] **R20261202.3** `wl_proofcheck.enforce` (`.claude/hooks/stop/wl_proofcheck.py:229-268`) stores the instruction's gate name and paths in the demand. `proof_evidenced` (`:181-193`) also discharges on either of these after `since`:
  - a Bash call, with its result back, that runs that gate or reads a scope path through `git show <rev>:`;
  - a worklist `--update` or `--tick` whose text starts with `PROOF` and names a scope path.

  Fixtures:
  - the 02:51Z demand (scope `packages/www/public/search-index*.json`, instruction `Run check:ci-search-index ...`), then `run.ts --only check:ci-search-index` with a result: discharged;
  - the 19:57Z demand, then a `--tick ... 'PROOF ... cli.json ...'`: discharged;
  - a `git show` of an unrelated path: kept;
  - `shape_cluster_diff` on the scope: still discharges.

  Test: .claude/rediacc_hooks/tests/test_wl_proofcheck_discharge.py.
- [ ] **R20261202.4** In `commit_ref_problem` (`.claude/hooks/stop/wl_cli.py:1704-1743`), with no `commit:<sha>` match, try bare 7-40 hex tokens, longest first, at most `EVIDENCE_CANDIDATES`, through `_commit_ref_landed`. Add a `CLI_TICK_COMMIT_REF_DETAIL["empty"]` entry for `commit:` with no hex after it.

  Fixtures:
  - `"U2+U7 landed <real landed sha>; gates rc=0"` ticks;
  - a real sha that has not landed refuses as unresolved;
  - `"CF token id 22fe248d ... commit:"` refuses with the empty-commit detail;
  - a fabricated 12-hex token refuses.

  Test: .claude/rediacc_hooks/tests/test_wl_tick_commit_ref.py.
- [ ] **R20261202.5** In the arms branch of the wake-timer check (`.claude/hooks/stop/wl_checks.py:5117-5129`), when there is no live background task and only time-triggered unfired arms, print `wl_wake.arm_command(me8, clamp(minutes_to_earliest, 1, WAKE_MAX_MIN))`.

  Fixtures:
  - an arm with NOT-BEFORE 48 h away prints `--minutes 110`;
  - one 12 min away prints `--minutes 12`;
  - a receipt-triggered arm keeps the default.

  Test: .claude/rediacc_hooks/tests/test_wl_armed_stop.py.
- [ ] **R20261202.6** After .1 to .5 land, re-count on the next window's blocklog, transcript and tick-refusal ledger. Record before and after for:
  - roster-dead turns on an agent whose newest notice says it waits on its own background work (against 21);
  - exhausted-survey writers-now-due turns with an unchanged open-box count (against 14);
  - proof re-demands after the ordered proof ran (against 2);
  - no-commit-ref refusals with a bare landed sha or an empty `commit:` (against 56);
  - armed-action wake-timer turns (against 7).

  Test: .claude/rediacc_hooks/tests/test_wl_retro.py.
