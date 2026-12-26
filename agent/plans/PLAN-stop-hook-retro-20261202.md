Status: ready
Depends-On: no-dep -- the stop-hook retro fixes stand alone; R20261202.3 touches wl_proofcheck.py beside the judge settle path of R20261117.2-.4 and R20261125.5, and R20261202.9 touches wl_judge.py `run_judge`, so both land after those boxes or in the same writer
Priority: P2 -- stop-hook friction: five measured causes of lost turns (band late), plus 17.9 h of measured stop-hook wall time and one more lost-turn cause (band early)
Concurrency: parallel
Owns: .claude/hooks/stop/wl_roster.py, .claude/hooks/stop/wl_stuckshell.py, .claude/hooks/stop/wl_writersnow.py, .claude/hooks/stop/wl_proofcheck.py, .claude/hooks/stop/wl_cli.py, .claude/hooks/stop/wl_checks.py, .claude/hooks/stop/worklist_messages.py, .claude/hooks/stop/wl_report.py, .claude/hooks/stop/wl_hookreport.py, .claude/hooks/stop/wl_judge.py, .claude/hooks/stop/worklist.py, .claude/rediacc_hooks/tests/**
First-Seen: 2026-12-02
Owner: d778be9d (adopted from retro a9395c1fb31a202ff 20261202)
Updated: 2026-12-02

# PLAN: Stop-hook retro, 2026-12-02 (bands late and early, lead session d778be9d, tracking #25361ac0 and #fdb65507)

**Scope.** This retro covers lead transcript bytes 1918359412 to 2262769934 of `d778be9d-a8e6-4b88-a419-e8a03e7e9888.jsonl`, from 2026-11-25T02:07Z to 2026-12-02T10:59Z.
- **Band late (#25361ac0)** wrote sections 1 to 5 over bytes 1918359412 to 2248460275. Those sections, their counts and boxes R20261202.1 to .6 are kept unchanged below.
- **Band early (#fdb65507)** adds bytes 2248460275 to 2262769934 (2026-12-02T02:02Z to 10:59Z). It also adds the stop-duration measurements of section 6, taken over the whole window.

The blocklog holds 384 rows, from 2026-11-25T15:06:55Z to 2026-12-02T10:44:12Z. Blocks led:
- judge 80 (judge flags: 82 continue, 26 sweep demands, 17 proof demands)
- writers-now-due 74, roster-dead 47, worktree-unlanded 44
- bg-orphan 30, wake-timer 21, stuck-shell 14, commit-review 13, plan-box-owed 13
- roster-unleased 10, unread-reports 10, open-items 7, bg-report 6
- wisdom-due 3, defer-expired 3, defer-audit 2, ci-red 2
- agent-state 1, agent-pushback 1, loop-next 1, reggate 1, plan-unimplemented 1
- named only: pending-ask 3, resume-dead-agent 1, giveup-claim 1, completion 1, hook-blind 1, idle-stall 1

Band early adds 7 blocklog rows to the 377 band late counted:
- unread-reports 5: 2026-12-02T09:10:38Z, 09:11:09Z, 09:14:04Z, 09:16:01Z, 09:16:20Z
- wake-timer 1: 10:20:55Z
- bg-orphan 1: 10:44:12Z

The transcript of band early holds 7 `Stop hook feedback` turns, at offsets 2257985076, 2258058454, 2258363738, 2258562040, 2258599726, 2260425511 and 2261218445, and one compaction (2248923532). The operator spoke at 2255331306 (`/ask`), 2260606015, 2260653694, 2261515905 and 2262418507. The last of these switched the session to effort high.

**Re-count of the R20261202 boxes.** None of .1 to .5 has landed (all are open), so nothing is re-counted. Band early saw:
- no roster-dead turn;
- no writers-now-due turn;
- no proof demand: the judge is off at effort quiet (`wl_judge.disabled`, `.claude/hooks/stop/wl_judge.py:50-56`);
- no tick refusal.

**Worked as designed in band early, not ranked:**
- **bg-orphan at 10:44:12Z (2261218445).** The flagged wait loop was `bsor5xfp7`, left behind by writer ae8680e7889413617 (B09). It polled `bwwo1keii.output` for a pass or fail line. `bwwo1keii` was the writer's full `.claude/rediacc_hooks/tests` run under `timeout 580`, killed with exit 143. Its failed notification reached the lead at 10:10:37Z (2260022162), so the loop's exit test could never match. The block was right. The lead's kill took one call (2261248771).
- **wake-timer at 10:20:55Z (2260425511).** The lead's timer had lapsed with 4 live tasks:
  - the drills and vm:check run `bey16w77r`, which completed after 10:44Z;
  - the loop above;
  - the bench deploy;
  - the docs translator.

  The block was right. R20261117.5 is the open box for the honesty of wl_wake.
- **Guard refusals in band early.** There were 9, each a one-off except the bulk-transform proof (2 at 2261761845). The review-record guard refused a read-only export script (2257788101). It is filed as #14ed8d46 (2257825239) and is out of scope for a Stop-hook retro.

**Fixed before or during this window, not re-ranked:**
- **bg-orphan and stuck-shell ordering kills of real work** (hints 2026-11-26T11:43Z and 12:31Z; the cf_retire verify blocked 3 times at 11:43-11:44Z, offsets 1994055134 to 1994230313).
  - `wl_bgsweep.live_command` and the live-work rule in `.claude/hooks/stop/wl_stuckshell.py:12` (2026-11-26) now report such a shell instead of killing it.
  - stuck-shell led no block after 2026-11-26T13:18Z (offset 1998888252).
  - The bg-orphan blocks after 11-29 (2123375784 to 2237474436, and 2261218445) are duplicate or stale wait loops and a shell starved on stdin. Each one named a real leftover.
- **worktree-unlanded on a staged index another agent left** (hint 2026-11-25T17:32Z). `N_WORKTREE_STAGED` (`.claude/hooks/stop/wl_checks.py:3230-3240`) covers it.
- **worktree-unlanded on a lease held on purpose** (hints 2026-11-26T04:18Z, 2026-11-27T06:30Z).
  - An armed action holds it now (`N_WORKTREE_ARMED`, `:3260`).
  - No hold is needed for a running ci:quick, because ci:quick judges a kept clone (`.claude/hooks/stop/wl_judge.py:895`).
  - No unlanded block fired after 2026-11-29T19:17Z (offset 2142696940).
- **writers-now ignoring review clusters** (hints 2026-11-26T16:21Z, 17:38Z): f6904b91b9. **Runners before surveys** (hint 2026-11-27T03:28Z): 523fade871.
- **Per-check stop timing** (PLAN-tooling-speed.md SP3, ticked at 0092052bb6). Every blocklog row carries `ms` (`.claude/hooks/stop/wl_checks.py:1431`). The report that should read it does not; see section 6.

**Already covered by open boxes, not re-proposed:**
- **The judge orders work on a held landing or a leased Plan agent** (hints 2026-11-26T05:57Z, 09:22Z): R20261117.2 and .3.
- **The judge demands AskUserQuestion while away** (1 recurrence): R20261125.5.
- **Wake-timer blocks on background tasks** (22 turns in band late, 1 in band early): R20261117.5.
- **Unread reports through `--list --unread`** (band late: 7 turns; the last two on 12-01, 2239405542 and 2242020947): R20261122.2. The 5 band-early turns have a different root, which section 7 covers.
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
| 1 | Stop-hook wall time, mostly the judge, which no report measures (section 6) | 744 passing stops (transcript `stop_hook_summary.durationMs`) took 11.19 h: p50 21.0 s, p90 150.8 s, max 673.3 s; 142 took over 60 s. 384 blocked stops (blocklog `ms`) took 6.73 h, of which the judge took 17,254 s (71.2%) over 83 rows: p50 159.9 s, 17 over the 240 s single-call timeout. | No turns. About 17.9 h of stop-hook wall time; on 11-26 and 11-27 (judge on) the passing-stop p50 was 238.0 s and 150.8 s, against 17.0 to 27.4 s on 11-28 to 12-02 (judge off) | Partly: SP3 (0092052bb6) records blocked-stop timing. Passing stops record none, and `.claude/hooks/stop/wl_hookreport.py:73` prints UNMEASURED. |
| 2 | roster-dead calls a writer finished while the harness says it waits on its own background work (section 1) | 21 of 122 roster-dead turns. The named agent's last task notification read "is waiting on its own background work". Offsets 1933954849 to 2215629215 (list in section 1). | 21 stop turns, 4 hint proposals (2026-11-25T14:34Z, 16:44Z; 2026-11-26T06:34Z; 2026-11-30T20:20Z), and workarounds: 3 resumes that woke a live agent (1996276134, 1996415290, 2201898442), a lease moved onto the raw shell (1996513441), a lease released on live work (2202040659) | no |
| 3 | writers-now-due orders a new round when the survey has no free cluster and HEAD moved, even though no box moved (section 2) | 14 turns after 2cf59e2de2 landed (11-26T23:11Z): 2038661789 to 2045451994, plus 2055014444 and 2055532593. All read "no unstaffed startable cluster left" over 347 open boxes. | 14 stop turns and 11 survey rounds (93c8cfaf to 9c9012ed, then 304249b5 and 85922b20) that re-sorted the same 347 boxes | Partly: 2cf59e2de2 added the movement test, but any HEAD commit counts as movement |
| 4 | unread-reports blocks on reports from sub-agents' own sub-agents, and on progress notes from checkers waiting on theirs (section 7) | 5 blocks in 5 min 42 s (09:10:38Z to 09:16:20Z). 47 store rows in those minutes were of this kind: 33 nested captures and 14 wait notes without `interim`. Hint 2026-12-02T09:11:19Z. | 5 stop turns, 29 report ids marked read by hand in 5 `--read` calls, 2 failed id-extraction probes (2258400834, 2258415877), 1 hint proposal | no |
| 5 | A proof demand is discharged only by `shape_cluster_diff`, so the proof the judge itself ordered never discharges it (section 3) | 10 proof-demand turns. 7 were on generator output. 2 re-demands came after the ordered proof ran: 1967202567 and 2028076048. | 2 re-demand turns, plus a third search-index pass and a fresh regeneration commit (1967244225 to 1967335471) | no |
| 6 | `--tick` refuses a real bare sha and an empty `commit:` with the same generic text (section 4) | 59 no-commit-ref refusals: 37 carry a bare 7-40 hex token with no `commit:`, and 19 carry `commit:` with nothing after it. 29 items were refused more than once, 51 extra calls in all. | 51 repeated tick calls, for example 5 in a row at 2026-11-30T10:17:07Z to 10:17:11Z | no |
| 7 | The wake-timer floor for a time-only armed action far in the future orders the default 30-minute timer (section 5) | 7 turns of "NO WAKE-UP TIMER: N armed action(s)", 1926257835 to 2160466423. Hint 2026-11-29T16:53Z: a NOT-BEFORE 2 days away (#0f42f15e). | A paused session woke every 30 min instead of every 110 min | no |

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

## 6. Stop-hook wall time is large, mostly the judge, and no report measures it

**What happened.**
- **Passing stops.**
  - **Source.** Every `stop_hook_summary` record in bytes 1918359412 to 2262769934 that carries `hookInfos[0].durationMs`: 744 records, 2026-11-25T02:15Z to 2026-12-02T10:51Z.
  - **Totals.** Sum 11.19 h, p50 21,027 ms, p90 150,763 ms, max 673,300 ms. 279 took 30 s or more; 142 took 60 s or more.
  - **By day:**

    | Day | Stops | Minutes | p50 |
    |---|---|---|---|
    | 11-25 | 61 | 82 | 19.7 s |
    | 11-26 | 32 | 138 | 238.0 s |
    | 11-27 | 67 | 175 | 150.8 s |
    | 11-28 | 122 | 36 | 17.0 s |
    | 11-29 | 144 | 87 | 20.3 s |
    | 11-30 | 145 | 74 | 19.9 s |
    | 12-01 | 117 | 54 | 18.6 s |
    | 12-02 | 56 | 25 | 27.4 s |

  - 408 more summaries (the blocked stops) carry no `durationMs`.
- **Blocked stops.** 384 blocklog rows; the sum of `ms` is 6.73 h, p50 18,651 ms, p90 176,360 ms, max 649,953 ms.
  - **judge:** 17,254 s (71.2%) over 83 rows. p50 159,948 ms; 71 rows over 120 s; 17 over `JUDGE_TIMEOUT_S = 240` (`.claude/hooks/stop/wl_judge.py:47`), so those needed at least two sequential calls. The max was 611,842 ms at 2026-11-26T19:11:23Z, and a defer-audit row took 534,903 ms at 16:49:27Z.
  - **The other 301 rows (no judge):** 5,968 s in all, p50 13.9 s, p90 40.4 s.
    - roster 1,753 s (29.4%, max 83.8 s)
    - setup 1,406 s
    - ci-queue 612 s
    - landed-work 515 s
    - sched-red 412 s (max 21.8 s, at 2026-12-02T10:44:12Z)
    - plan-file 296 s
- **When the judge ran.**
  - The last blocklog row with a `judge` duration is 2026-11-29T19:45:54Z, and the judge ledger's last row is 2026-11-29T19:58Z.
  - From then on the session ran at effort quiet, where `wl_judge.disabled` turns the judge off (`.claude/hooks/stop/wl_judge.py:50-56`). The drop in the passing-stop p50 from 150-238 s to 17-27 s matches that.
  - At 2026-12-02T10:58:34Z (2262418507) the operator set effort high, so the judge runs again from the next stop.
- **The report says the timing is missing.** The hook report in this retro's brief printed "Stop-check timing: UNMEASURED ... not on this tree", but SP3 is ticked (0092052bb6) and all 384 rows carry `ms`.

**Root cause.**
- `wl_hookreport.STOP_TIMING_OWED` is a fixed string (`.claude/hooks/stop/wl_hookreport.py:73-76`, printed at `:444`, docstring `:27`). It was written before SP3 landed and never re-pointed at `ms`.
- `blocklog` (`.claude/hooks/stop/wl_checks.py:1419-1442`) writes a row only for a BLOCKED stop. Passing stops, 744 of the 1,128 summaries and 11.19 h of the 17.9 h, leave no per-check row, so their cost cannot be split.
- `run_judge` (`.claude/hooks/stop/wl_judge.py:870-1057`) keeps the `claude -p` envelope's `num_turns` and cost only for failure text (`_envelope_bits`, `:322-350`). The row keeps no wall time per attempt, no `duration_api_ms` and no prompt size. So a 160 s p50, against the 30 s the comment at `:43-44` measured, cannot be split into queueing, turns or prompt size.

**Fix.**
- **(a)** Every stop appends one timing row to `.stoptime-<me8>.jsonl` beside the blocklog: `{at, blocked, lead_key, ms}`. It is written from the `__main__` guard of `.claude/hooks/stop/worklist.py` (the `SystemExit` handler that already knows `_RUN["stop"]`), with `blocked` taken from a module flag that `blocklog` sets. It is `O_APPEND` and its failures are swallowed, like `blocklog`.
- **(b)** `wl_hookreport` drops `STOP_TIMING_OWED`. Its Stop-check section reads `.stoptime-*` and `.blocklog-*` over the ledger window and prints, per segment, total s, p50, p90 and max, plus the passing and blocked totals. The `stopP50Ms` budget becomes that number. No rows at all prints "no stop rows in the window", never zero.
- **(c)** `run_judge` returns `call = {attempts, wall_ms: [..], duration_api_ms, num_turns, prompt_chars, riders}` alongside the verdict. `judge_flags` (`.claude/hooks/stop/wl_checks.py:1445`) copies it into the blocklog row, and (a) copies it into the timing row. The next retro can then say which part of the 160 s to cut. No speed-up is proposed until it is measured.

## 7. unread-reports blocks on nested agents' reports and on coordinators' wait notes

**What happened.**
- **The blocks.** At 09:09:36Z to 09:09:55Z the lead dispatched six read-only triage agents over 1,005 open review findings (2257853657 to 2257898465). Several split their share across sub-agents of their own. Then 5 unread-reports blocks fired, at 09:10:38Z, 09:11:09Z, 09:14:04Z ("20 on branch 1121-1"), 09:16:01Z and 09:16:20Z.
- **The rows they named.** The report store (`~/.claude/agent-reports/home_developer_console/index.jsonl`) between 09:09:59Z and 09:16:08Z holds:
  - **33 nested captures.** These agents' meta sidecars carry `spawnDepth: 2` and a `parentAgentId` that is a sub-agent: a79d2e99, ad57ae5c, af7adf72, a1cc4b52 and aaa28163. Their results went to their parent, not to the lead. 14 of them carry `[SILENT]` only because their verdict line is under `SILENT_FLOOR = 200` (`.claude/hooks/stop/wl_report.py:54`, `:931`). Example: 149b0331, "PRESENT: 35, NOT_A_BUG: 8, STALE: 5", 53 bytes.
  - **14 coordinator wait notes without `interim`.** f72e18aa and -2 to -5 ("Five shard agents are running"), e5c4d078 and -2 to -7, and 16321952 and -2. Only 16321952-3 and -4 carried `interim`, from a Monitor.
- **What the lead did.**
  - It marked 29 ids read by hand: 3 (2258025155), 1 (2258089349), 20 (2258441447), 4 (2258584417) and 1 (2258620003).
  - Two attempts failed to parse the id column first (2258400834, 2258415877).
  - It filed hint 2026-12-02T09:11:19Z (2258089349).
- **What the hint got wrong.** The hint calls the cause the same as section 1. It is a separate one: section 1 is the roster's liveness path (`wl_roster.py`), while this is the report inbox (`wl_report.py`).

**Root cause.**
- `unread` (`.claude/hooks/stop/wl_report.py:293-334`) has no lineage test. Every capture of the session is the lead's to read, whoever spawned the agent.
- The lineage data is already there: `wl_roster.load_metas` (`.claude/hooks/stop/wl_roster.py:209-256`) exposes `parent`, `depth` and `finished` for every agent. `.claude/hooks/stop/wl_roster_resume.py:12` already rules that "a nested agent is its parent agent's to resume".
- At capture, `interim` comes only from an armed shell or Monitor (`.claude/hooks/stop/wl_report.py:1054-1066`). `_still_waiting` (`:366-392`) asks the same two things. A coordinator that ended its turn to wait on background sub-agents is neither, so its wait note is a [SILENT] report.
- Auto-read cannot save either kind:
  - `mark_delivered` never auto-reads a silent entry (`:770`).
  - `delivered_ids` reads only the lead's own transcript (`.claude/hooks/stop/wl_checks.py:7021-7024`), and a nested agent's completed notification lands in its parent's transcript.

**Fix.**
- **(a)** `unread` holds an entry whose agent's meta names a sub-agent parent (`depth >= 2`) while either of these is true:
  - the parent's meta is not `finished`;
  - the parent's own transcript holds a completed `<task-notification>` with a `<result>` for that child, read by `delivered_ids(parent_jsonl, require_result=False)`.

  It fails closed: a parent that finished without receiving the child's notification leaves the entry visible.
- **(b)** At capture, an agent with any meta whose `parent` is that agent and that is not `finished` is `interim = "agents:<n>"`. `_still_waiting` returns True while any such child is unfinished. A later capture supersedes the entry through the existing `superseded` path (`:315-330`).

## Decisions

- **D1 (friction 1).**
  - DEFAULT: reuse the live-work rule and read the harness notice. No new lease state.
  - WHY: 21 blocks named agents doing real work. The kill-side fix already proves the descendant test (`.claude/hooks/stop/wl_stuckshell.py:210`).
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
- **D6 (friction 6).**
  - DEFAULT: measure every stop and every judge call before cutting anything. No judge budget change and no effort-table change in this plan.
  - WHY:
    - 17.9 h of stop wall time in 7 days, 71% of the blocked-stop time in the judge.
    - The judge's p50 (160 s) is five times the 30 s its own comment measured, and nothing on disk says why.
    - The effort-high switch at 10:58Z brings the judge back now.
  - HOW: a `.stoptime-<me8>.jsonl` row per stop, `wl_hookreport` reading `ms`, and judge call facts in both rows.
- **D7 (friction 7).**
  - DEFAULT: a nested agent's report belongs to its parent, and a coordinator waiting on unfinished child agents is interim.
  - WHY: 47 of the store rows behind 5 blocks in 6 minutes were addressed to a coordinator, not to the lead. The harness's own lineage (`parentAgentId`, `spawnDepth`, `finished`) settles both cases without reading the text.
  - HOW: a lineage hold in `unread` and a child-agent arm in capture and `_still_waiting`. Both fail closed when the parent finished without delivery.

## Sequencing

1. R20261202.1 (wl_roster.py, wl_stuckshell.py), R20261202.4 (wl_cli.py) and R20261202.7 (wl_report.py) first. They touch disjoint files and remove the most turns.
2. R20261202.2 (wl_writersnow.py), R20261202.5 (wl_checks.py arms branch) and R20261202.8 (worklist.py guard, a `stoptime` sibling of `blocklog` in wl_checks.py, wl_hookreport.py) are independent. .5 and .8 touch different functions of wl_checks.py.
3. R20261202.3 (wl_proofcheck.py) and R20261202.9 (wl_judge.py `run_judge`, `judge_flags`) land after R20261117.2-.4 and R20261125.5, or in the same writer, because all of them touch the judge path. .9 needs .8's timing row.
4. R20261202.6 runs after .1 to .5 land. R20261202.10 runs after .7 to .9 land.

## Tasks

- [x] **R20261202.1** Three changes to roster liveness:
  - `wl_stuckshell.classify` (`.claude/hooks/stop/wl_stuckshell.py:89-106`) takes `live(sid)` and keeps a runtime-stuck waiter whose shell has a `wl_bgsweep.live_command` descendant. `wl_roster.shell_waiters` (`.claude/hooks/stop/wl_roster.py:680-693`) passes it.
  - `_ARMED` (`:725`) also matches `"taskId":"<id>"`.
  - `armed_waiters` (`:696-722`) counts an agent whose newest lead-transcript task notification says "is waiting on its own background work" while it holds an armed task whose stream has not ended.
    (ticked) 2026-12-02T14:16:41Z by d778be9d: commit:16f0d08376

  Fixtures:
  - a waiter 60 min into a shell whose child is `python3 -m rediacc_ci.housekeeping.cf_retire archive` is live;
  - the same shell with only `sleep` under it is stuck;
  - a subagent transcript with a Monitor `"taskId":"bd1e8o2cc"` and no notification is a waiter;
  - the same transcript with `<task-id>bd1e8o2cc</task-id>` after it is not;
  - the waiting notice with an ended stream is not a waiter.

  Test: .claude/rediacc_hooks/tests/test_wl_waiter_controls.py.
- [x] **R20261202.2** `start_round` (`.claude/hooks/stop/wl_writersnow.py:1185`) records `open_sig`, a sha256 over the sorted open Promoted sigs plus the open review-finding ids. `capacity` (`:815-816`) sets `moved = ticked > 0 or sig unknown or sig changed` and drops the HEAD-time test.
    (ticked) 2026-12-03T18:36:59Z by d778be9d: commit:cae1c43bfd queue_sig/open_sig in wl_writersnow.py; tests test_wl_writersnow.py; pytest 177 passed rc 0

  Fixtures:
  - a survey 10 min old with no free cluster, 0 ticks, a newer HEAD commit and an unchanged sig: not due;
  - the same with one new open finding: due;
  - a round row without `open_sig`: due (unknown counts as moved).

  Test: .claude/rediacc_hooks/tests/test_wl_writersnow.py.
- [x] **R20261202.3** `wl_proofcheck.enforce` (`.claude/hooks/stop/wl_proofcheck.py:229-268`) stores the instruction's gate name and paths in the demand. `proof_evidenced` (`:181-193`) also discharges on either of these after `since`:
  - a Bash call, with its result back, that runs that gate or reads a scope path through `git show <rev>:`;
  - a worklist `--update` or `--tick` whose text starts with `PROOF` and names a scope path.
    (ticked) 2026-12-02T12:58:05Z by d778be9d: writer TICK done: landed b7a892faae81; commit:b7a892faae81 .claude/hooks/stop/wl_proofcheck.py:1

  Fixtures:
  - the 02:51Z demand (scope `packages/www/public/search-index*.json`, instruction `Run check:ci-search-index ...`), then `run.ts --only check:ci-search-index` with a result: discharged;
  - the 19:57Z demand, then a `--tick ... 'PROOF ... cli.json ...'`: discharged;
  - a `git show` of an unrelated path: kept;
  - `shape_cluster_diff` on the scope: still discharges.

  Test: .claude/rediacc_hooks/tests/test_wl_proofcheck_discharge.py.
- [x] **R20261202.4** In `commit_ref_problem` (`.claude/hooks/stop/wl_cli.py:1704-1743`), with no `commit:<sha>` match, try bare 7-40 hex tokens, longest first, at most `EVIDENCE_CANDIDATES`, through `_commit_ref_landed`. Add a `CLI_TICK_COMMIT_REF_DETAIL["empty"]` entry for `commit:` with no hex after it.
    (ticked) 2026-12-02T14:13:41Z by d778be9d: writer TICK done: landed 8677b5037457; commit:8677b5037457 .claude/hooks/stop/wl_cli.py:1

  Fixtures:
  - `"U2+U7 landed <real landed sha>; gates rc=0"` ticks;
  - a real sha that has not landed refuses as unresolved;
  - `"CF token id 22fe248d ... commit:"` refuses with the empty-commit detail;
  - a fabricated 12-hex token refuses.

  Test: .claude/rediacc_hooks/tests/test_wl_tick_commit_ref.py.
- [x] **R20261202.5** In the arms branch of the wake-timer check (`.claude/hooks/stop/wl_checks.py:5117-5129`), when there is no live background task and only time-triggered unfired arms, print `wl_wake.arm_command(me8, clamp(minutes_to_earliest, 1, WAKE_MAX_MIN))`.
    (ticked) 2026-12-02T12:58:03Z by d778be9d: writer TICK done: landed 9f6f1462f4c6; commit:9f6f1462f4c6 .claude/hooks/stop/wl_checks.py:1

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
- [x] **R20261202.7** Two lineage rules in the report inbox:
  - `wl_report.unread` (`.claude/hooks/stop/wl_report.py:293-334`) holds an entry whose agent meta (`wl_roster.load_metas`, `.claude/hooks/stop/wl_roster.py:209`) has `depth >= 2` and a sub-agent `parent`. It holds while the parent is not `finished`, or while the parent's transcript holds a completed notification for the child (`delivered_ids(parent_jsonl, require_result=False)`).
  - The SubagentStop capture (`:1054-1066`) sets `interim = "agents:<n>"` when unfinished metas name the agent as parent. `_still_waiting` (`:366-392`) returns True while any such child is unfinished.
    (ticked) 2026-12-02T18:16:13Z by d778be9d: writer TICK done: landed 89ef4cd0d38b; commit:89ef4cd0d38b .claude/hooks/stop/wl_report.py:1

  Fixtures, built from the 2026-12-02T09:10Z rows:
  - 149b0331 (depth 2, parent aaa2816321952a5f9 unfinished): held;
  - the same after the parent's transcript carries `<task-id>a82ce149b0331944c</task-id>` completed: held;
  - the parent finished with no such notification: visible;
  - f72e18aa captured with 5 unfinished child metas: interim, held while waiting, superseded by f72e18aa-6;
  - a depth-1 agent with no children and a 53-byte final: visible as today.

  Test: .claude/rediacc_hooks/tests/test_wl_report_inbox.py.
- [x] **R20261202.8** Stop timing for every stop, and a report that reads it:
  - A `stoptime(worklist, me8, blocked, lead_key)` beside `blocklog` (`.claude/hooks/stop/wl_checks.py:1419-1442`) appends `{at, blocked, lead_key, ms: R.durations()}` to `.stoptime-<me8>.jsonl`. It is called once per stop from the `SystemExit` handler of `.claude/hooks/stop/worklist.py`'s `__main__` guard when `_RUN["stop"]`, and `blocklog` sets the `blocked` flag.
  - `wl_hookreport` removes `STOP_TIMING_OWED` (`.claude/hooks/stop/wl_hookreport.py:73-76`, `:444`, `:27`). Its Stop-check section prints, per segment over the ledger window, total s, p50, p90 and max from `.stoptime-*` (falling back to `.blocklog-*` `ms`), plus passing and blocked totals, and sets `stopP50Ms`.
    (ticked) 2026-12-06T20:07:17Z by d778be9d: commit:712700bab6 read clause by clause on HEAD by a reader agent: c52b8fba36, 712700bab6: wl_checks.py stoptime_begin/stoptime/stoptime_flush (row {at, blocked, lead_key, ms} to .stoptime-<me8>.jsonl), called from worklist.py in the SystemExit handler under _RUN['stop']; wl_hookreport.py NO_STOP_ROWS, :465-529 reader (stoptime with blocklog fallback, stopP50Ms), :535-545 section; STOP_TIMING_OWED gone from .claude/hooks. Fixtures in .claude/rediacc_hooks/tests/t

  Fixtures:
  - a blocklog of 3 rows with `judge` 159948/611842/20000 ms and a stoptime of 2 passing rows prints the judge total, p50 and max and the passing total;
  - no rows prints "no stop rows in the window";
  - `--check-snapshot` passes with the new section.

  Test: .claude/rediacc_hooks/tests/test_wl_hookreport.py.
- [x] **R20261202.9** `run_judge` (`.claude/hooks/stop/wl_judge.py:870-1057`) returns `call = {attempts, wall_ms, duration_api_ms, num_turns, prompt_chars, riders}` from each `claude -p` envelope and its own monotonic clock. `judge_flags` (`.claude/hooks/stop/wl_checks.py:1445`) and the R20261202.8 timing row carry it. Nothing changes about the verdict, the timeout or the budget.
    (ticked) 2026-12-03T18:37:01Z by d778be9d: commit:c52b8fba36 per-call judge facts in wl_judge.py, carried by wl_checks.py; test_wl_judge_state.py; pytest 177 passed rc 0

  Fixtures:
  - an envelope with `duration_api_ms: 41000`, `num_turns: 3` and one attempt fills `call`;
  - the retry path at `:1057` records `attempts: 2` and two `wall_ms`;
  - a timeout records the attempt with `wall_ms` at the budget and no `duration_api_ms`.

  Test: .claude/rediacc_hooks/tests/test_wl_judge_state.py.
- [ ] **R20261202.10** After .7 to .9 land, re-count on the next window's blocklog, `.stoptime` ledger and report store. Record before and after for:
  - unread-reports blocks whose rows are nested captures or child-agent wait notes (against 5 blocks, 47 rows, 29 hand-marked ids);
  - passing-stop and blocked-stop wall time per segment, now from `.stoptime` (against 11.19 h passing and 6.73 h blocked);
  - judge p50 and its split into `duration_api_ms`, `num_turns` and prompt size (against p50 159.9 s, 17 over 240 s).

  Test: .claude/rediacc_hooks/tests/test_wl_retro.py.
