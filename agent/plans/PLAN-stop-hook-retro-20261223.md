# PLAN: Stop-hook retro, 2026-12-23 (band early, lead session d778be9d, tracking #eaf8ad5c)

Status: ready
Depends-On: no-dep -- the open boxes R20261209.1 to .4 and .6 to .8 touch some of the same files, but no box here needs their code
Priority: P2 -- stop-hook friction: one false refusal class and one fail-open timeout in the guards, and finished writers' items that the report fold misses
Concurrency: parallel
Owns: .claude/hooks/stop/wl_reportfold.py, .claude/hooks/stop/wl_report.py, .claude/hooks/stop/wl_checks.py, .claude/hooks/stop/wl_judge.py, .claude/hooks/stop/wl_cli.py, .claude/rediacc_hooks/guards/block_gate_contract_shell_write.py, .claude/rediacc_hooks/guards/block_effort_line_shell_write.py, .claude/rediacc_hooks/guards/block_roundlog_truncate.py, .claude/rediacc_hooks/guards/test-*.py, .claude/rediacc_hooks/tests/**
First-Seen: 2026-12-23
Owner: d778be9d (adopted from retro plan-agent 20261223; the agent cannot see its own id, so the lead fills it in)
Updated: 2026-12-23

**Scope.** This retro covers lead transcript bytes 2740841384 to 3496196367 of `d778be9d-a8e6-4b88-a419-e8a03e7e9888.jsonl`, from 2026-12-09T12:03Z to 2026-12-23T19:48Z. The range holds 1425 `Stop hook feedback` turns and 698 PreToolUse refusals. The blocklog holds 1430 rows, from 2026-12-09T12:03:45Z to 2026-12-23T19:21:11Z.

Blocks by leading key:
- red-unrouted 238, open-items 224, judge 211, worktree-unlanded 99, writers-now-due 85
- roster-dead 69, ready-unstaffed 67, starving-hold 57, plan-unimplemented 46, reggate 43
- agent-state 36, plan-adopted 35, bg-report 31, plain-words 29, idle-capacity 28
- 17 or fewer each: wisdom-due, commit-review, wake-timer, defer-audit, defer-expired, bg-orphan, roster-unleased, plan-box-owed, unread-reports and the rest

Judge flags in the blocklog: 259 continue, 33 sweep demands, 9 proof demands. The judge ledger holds 267 verdicts in the window (211 continue, 56 stop), the last at 2026-12-21T18:03Z. The tick-refusal ledger holds 550 rows for 297 items. There were no hint proposals.

**The window has three parts, and most of the friction is in the first.** From the `.stoptime` ledger:

| Part | Stops | Blocked | p50 per stop | Total |
|---|---|---|---|---|
| Before the graded effort table (17e17de95f, 2026-12-18T21:04Z) | 1429 | 1377 | 209.3 s | 117.8 h |
| From there to the Stop speed-up (70b4e3ccb8, 2026-12-22T22:34Z) | 98 | 45 | 145.5 s | 4.8 h |
| After the speed-up | 150 | 9 | 33.8 s | 1.8 h |

The last part ran at effort `proof`, set on 2026-12-22, where the judge and most checks are off. Its low numbers come from the level and the speed-up together, and this window cannot separate them. Checks that speak only at `on` are ranked for the day the level goes back.

**Fixed during this window, not ranked:**
- **red-unrouted (238).** It is `advise` since 17e17de95f, with no block after 2026-12-18. Of the 138 turns that opened with "WORK NOT ROUTED TO ITS AUTHOR", 124 were followed by a SendMessage to a named target before the next stop.
- **open-items (224), plan-unimplemented (46), plain-words (29).** Also `advise` since 17e17de95f, with no block after 2026-12-18.
- **The exhausted-survey round (R20261209.5).** The `.sigs` sidecar landed as cb74b22dfb on 2026-12-09, though its box is still open. "A new round is due" opened 4 turns, against 171 in the last window. The other 58 writers-now-due openings are the 20-minute cadence.
- **ci-queue time.** Its p50 rose from 5.3 s on 12-12 to 88.8 s on 12-13. It was 3.1 s on 12-23, after 70b4e3ccb8.
- **Hand-run checks at `proof`.** Fixed by a52206d62f on 2026-12-23T19:06Z. The stop at 3494419894 (19:21Z) names hostinger, vm and prod. Section 5 covers how the gap stayed unseen.

**Counted, not ranked:**
- **UNLANDED LEASE and its deferred form (39 turns).** 19 named only leases already named. Lease 968 came up 13 times and lease 979 came up 10 times.
- **SET-ASIDE LEASES (5 turns).** Three came within 7 minutes on the same two leases (3404680520, 3404969167, 3405043095).
- **Writer-brief refusals.** The largest guard group, with 198 for `general-purpose` briefs alone. This retro did not break them down by missing line.
- **`block_commit_of_live_writer_file`.** It hit its 20 s budget and failed open at 2026-12-22T20:17:55Z and 20:19:35Z. The cause was not investigated.

## Ranking by cost to the session

| Rank | Point | Count in this window | Turns lost | Already fixed by? |
|---|---|---|---|---|
| 1 | A finished writer's second item is never folded, so it blocks as "leased to a finished worker" (section 1) | 204 turns opened with that text; 69 led by roster-dead. 6 of 54 agents leased since 2026-12-22T22:00Z held two or more items | 204 in total; 2 proven to be this cause | Partly: e64710696d and 11e6e50033 fold one item per agent |
| 2 | The judge continues on leases that another check already names (section 2) | About 76 of 211 continues speak of unstaffed work or a lease in no land entry | up to 76, only at `on` | Partly: b06ccaa68b names set-aside leases without the judge |
| 3 | The round-log guard refuses programs that touch no round log (section 3) | 4 refusals on 12-23 in the lead transcript, plus one of this retro's own read-only commands | 4 tool calls | 276b005cc7, which did not hold for #26e2e76f |
| 4 | Two guards misjudge a chain of worklist calls: one times out and fails open, one refuses (section 4) | 4 timeouts of `block_gate_contract_shell_write`; 2 false refusals by `block_effort_line_shell_write` | 2 tool calls, and 4 commands that guard never judged | No |
| 5 | A level change silences a class of work and nobody is told (section 5) | About 255 open steps, for about 32 h | None; the work stood still | The one case, by a52206d62f |
| 6 | An agent's leftover wait shell files an empty report that blocks (section 6) | 2 of the 9 unread-reports blocks | 2 | R20261202.7 covers other lineage cases |

**Re-count of the open R20261209 boxes.** No code for .1 to .4 or .6 to .8 was found on HEAD. Their frictions are still there and are not proposed again:

| Box | Last window | This window |
|---|---|---|
| .1 and .2, judge segment against the model call | 30.6 h against 2.4 h, 322 rows | 34.0 h against 2.1 h, 273 rows; p50 459 s against 26 s |
| .3 and .4, continues on "orphaned" items | 16 | 22 |
| .6, reggate blocks whose instruction confirms a test or wants no gate | 78 of 119 | 35 of 43 |
| .7, continues on a timer "not armed" | 34 | 36 |
| .8, `no-evidence` refusals that carried `nocommit:` | not counted this way | 213 rows, 154 items |

The .6 friction shrank with d975a0387b and 3a66c50b15 (2026-12-12), which settle a fix that ships its own test. The judge rows are all from before 70b4e3ccb8, so .1 needs new rows at `on` before .2 picks a step to cut.

## 1. A finished writer's second item is never folded

**What happened.** "LEASED TO A FINISHED WORKER" opened 204 turns.
- 177 of them came within 15 minutes of the worker's finish (median 6.3 minutes).
- 174 named a worker for the first time. It is mostly one blocked turn per finish, not a repeat.

roster-dead is a FLOOR key, so it blocks at every level. It led 5 of the 9 blocks after the speed-up.

Two of those are explained by the store (`agent/worklist/d778be9d.jsonl`):
- **3466789571 (12-23T03:55Z).** Agent aa82eeeba2bab360f held #67cb0f5b and #43920479. Its report was folded onto #43920479 at 03:51:07Z. #67cb0f5b got no event and blocked.
- **3467527470 (12-23T04:13Z).** Agent a5a4da05b29e31b79 held #a36aaffb and #28103ac0. Its report was folded onto #28103ac0 at 04:07:23Z. #a36aaffb blocked.

In both, the unfolded item is the spawn-tracking row and the folded one is the item the lead leased seconds or minutes later. Older lease events are compacted out of the store, so the other turns cannot be attributed.

**Root cause.** `find_item` (`.claude/hooks/stop/wl_reportfold.py`) collects every item leased to the agent, sorts by lease time and returns only `hits[0]`. `fold_report` (`:301`) then releases, retires or re-leases that one item. The stop-log row shows no `fold_error`, so the miss is silent.

**Fix.** Fold onto every item leased to the agent itself. The newest one carries the full note and the lease move. Each other item gets a one-line pointer to it and is released, or retired under the same rule as today. A child's report still folds onto one ancestor item only.

## 2. The judge continues on leases another check already names

**What happened.** About 76 of the 211 continues speak of unstaffed work or a lease in no land-queue entry (a text match over the ledger's reasons), from 12-10T07:10Z to 12-21T18:03Z. Examples:
- 2026-12-17T01:16Z: "Three leases are NOT STAFFED".
- 2026-12-17T08:50Z: lease 848 "sits in no land-queue entry".
- 2026-12-21T18:03Z: "their lease sits in no pending or running land entry".

Many were right when they fired. Since b06ccaa68b (2026-12-19) a mechanical check names every set-aside lease with the step that moves it. The judge finding the same leases costs a second turn and a slow judge run.

**Root cause.** `_judge_facts` (`.claude/hooks/stop/wl_checks.py:4907`) gives the judge the staffing of each lease, but not which leases the Stop hook already reports itself.

**Fix.** Add the lease ids named by the worktree-unlanded and set-aside readers to the facts, under a line saying the hook orders those itself. The judge may continue on any lease outside that list.

## 3. The round-log guard refuses programs that touch no round log

**What happened.** Four refusals on 12-23: 3478805464 (10:56Z, #26e2e76f), 3494359696 (19:18Z), 3495235592 (19:35Z) and 3495341700 (19:37Z). Three were replayed against HEAD, and all three are still refused. Slicing a string is not what triggers it:
- **3478805464.** The program holds the literal `/**\n * How long an archived...`, a doc comment it writes into a TypeScript file. `_glob_reaches_log_dir` reads the `/**` as a recursive glob. 276b005cc7 was meant to cover comment openers and does not cover this shape.
- **3495341700.** The program lists old command names, `pr-babysit` among them, which is also the stem of every round-log name. That puts a log in play. Its only file write goes to the literal `/tmp/gp/commit-files`, but `_follow` reports part of the program as not followed, so it is refused.
- **3495235592.** Refused with no glob in the trace, so the stem is the likely trigger. This was not confirmed.

One of this retro's own read-only programs was refused too. It wrote nothing and named the stem in a search string.

**Root cause.** `_program_truncates` (`.claude/rediacc_hooks/guards/block_roundlog_truncate.py:2063`) refuses when a log is in play and anything in the program could not be followed. Two readings put a log in play too easily: a comment opener followed by a line break, and the bare stem as a whole word.

**Fix.**
1. A literal whose `/**` or `/*` is followed by a line break is comment text, not a glob, under the limits `_delimiter_as_text` already sets.
2. A string constant equal to the bare stem, used only as list, dict or comparison data, does not put a log in play. A stem that is joined, formatted or handed to a call still does.
3. Controls: the three commands above pass. The 2026-08-19 program, `'pr-babysit' + '-x.md'` and an f-string on the stem are still refused.

## 4. Two guards misjudge a chain of worklist calls

**What happened.** At 12-23T19:23:54Z and 19:24:13Z the lead ran several `$W --add`, `--lease` and `--plan-tick` calls in one command (3494647216, 3494651374). `block_effort_line_shell_write` refused both. `block_gate_contract_shell_write` ran out of its 20 s budget and failed open. The ledger holds 4 such timeouts of that guard, one of them on 12-22T21:16Z.

The effort-line refusal at 3493106493 (18:51Z) is not a misfire: that program wrote QUEUE.md and named `effort`.

**Root cause, the timeout.** `_findings` (`.claude/rediacc_hooks/guards/block_gate_contract_shell_write.py:567`) calls `_argument_only` (`:528`) once per word of each unlisted command. Each call reads and walks the whole of worklist.py again. The answer depends only on the run, not on the word. The first command made 71 such walks and took 5.5 s in a profiled replay; the second made 36 and took 2.5 s. On the loaded machine that passed 20 s.

**Root cause, the refusal.** The shell variable alone is not the cause: `$W --add ... "note"` passes on HEAD. Two things were needed:
- worklist.py had uncommitted edits (they landed at 19:39Z in affee40512), so the walk no longer skipped it as tracked and unchanged, and read its source, which names `rediacc-stop-off.json`.
- An argument held a value the walk cannot expand, such as `$A` or `commit:$H`, which is an "unknown" record.

Shape 3 in `_offending` joins the two and refuses. The replay confirms it: both commands pass with the file as committed and are refused with the file treated as modified.

**Fix.**
1. Compute `_argument_only` once per run inside `_findings`.
2. In shape 3, an unknown record that is only an argument of a script run by path counts when the command text or an inline program names the marker, not when only that script's own source does. A program the walk cannot read is still refused.

## 5. A level change silences a class of work and nobody is told

**What happened.** Effort went to `proof` on 2026-12-22 (4537baa70d, 10:36Z). From then until a52206d62f (12-23T19:06Z), about 32 hours, no check asked for the hand-run checks of open plan steps. That commit counts about 255 such steps. The operator had to raise it.

**Root cause.** The level is one word, and `--queue-set` (`.claude/hooks/stop/wl_cli.py`) does not say what the new level stops asking for. The a52206d62f fix covers this one class.

**Fix.** When `--queue-set` changes the effort level, print the staffing lanes the new level no longer asks for, each with its count of ready items. This informs only and blocks nothing.

## 6. A leftover wait shell files an empty report that blocks

**What happened.** Two unread-reports blocks held one empty report each:
- **3445192713 (12-22T21:57Z).** Report ab6200ee146eab749-4: "That monitor expired after the floor run had already finished".
- **3450306475 (12-22T23:55Z).** Report af2d7d9ac790b873d-6: "a leftover wait shell for the same finished `verify-changed` run".

The second agent had already filed three reports with substance (af2d7d9ac790b873d, -2 and -3).

**Root cause.** `unread` (`.claude/hooks/stop/wl_report.py:294`) drops a silent interim capture only when a later capture of the same agent exists. The last one has none, so it comes due when its wait ends.

**Fix.** A silent capture is marked read as `superseded` when an earlier capture of the same agent has substance and the agent was not resumed by a SendMessage in between. A first report that is silent still blocks.

## Decisions

- **D1 (friction 1).**
  - DEFAULT: fold every item leased to the finished agent; the newest one carries the full note.
  - WHY: roster-dead blocks at every level, and both traced cases are the second item.
  - HOW: `find_item` returns all own hits and `fold_report` loops over them.
- **D2 (friction 2).**
  - DEFAULT: tell the judge which leases the hook already names; do not remove lease staffing from its facts.
  - WHY: the judge was often right, and a lease no check names must still be caught.
  - HOW: one more field in `_judge_facts` and one line in `render_facts`.
- **D3 (friction 3).**
  - DEFAULT: narrow what puts a log in play; keep refusing what cannot be followed.
  - WHY: the guard exists because of a real loss, and both false triggers are plain text.
  - HOW: two exemptions, each with a control that stays refused.
- **D4 (friction 4).**
  - DEFAULT: remove the repeated walk; do not raise the budget.
  - WHY: the dispatcher's own message says to fix the guard, and a timeout here lets the command through unjudged.
  - HOW: one result per run, and a test that counts walks instead of seconds.
- **D5 (friction 5).**
  - DEFAULT: print the silenced lanes at the change; add no new block.
  - WHY: the operator chose the level, so they need the effect, not a refusal.
  - HOW: reuse `wl_writersnow.drills_owed` and the lane counts.
- **D6 (friction 6).**
  - DEFAULT: drop only silent captures that follow a report with substance.
  - WHY: a first silent report is the case the check exists for.
  - HOW: one more superseded arm in `unread`.

## Sequencing

1. .1 first: it is the only item here that costs turns at the current level.
2. .3, .4 and .5 next, in any order. They are separate guard files, and they close #26e2e76f and #d1d0c8b5.
3. .6 and .7 are independent.
4. .2 before the level returns to `on`, together with R20261209.7, since both touch the judge facts.
5. .8 after the others land, on a window that includes stops at `on`.

## Tasks

### Phase 1: the boxes

Wire: none -- each box lands with its own test and is live on merge; no separate switch-on step
- [x] **R20261223.1** `find_item` and `fold_report` (`.claude/hooks/stop/wl_reportfold.py:301`) fold a finished agent's report onto every item leased to the agent itself: the newest gets the full note and the lease move, each other one a pointer to it and a release or retirement under the present rule. A child's report still reaches one ancestor item. Control: an agent holding two items, as in #67cb0f5b and #43920479, leaves neither leased. Test: .claude/rediacc_hooks/tests/test_wl_reportfold.py.
    (ticked) 2026-12-23T20:37:35Z by d778be9d: landed commit:f7053bec31; .claude/rediacc_hooks/tests/test_wl_reportfold.py red 3 of 46 at b50849f4b0, rc=0 with the fix
- [ ] **R20261223.2** `_judge_facts` (`.claude/hooks/stop/wl_checks.py:4907`) adds the lease ids the worktree-unlanded and set-aside readers name at this stop, and `render_facts` (`.claude/hooks/stop/wl_judge.py`) prints them as already ordered by the hook. A lease outside the list stays judgeable. Test: .claude/rediacc_hooks/tests/test_wl_judge_staffing.py.
- [ ] **R20261223.3** `block_roundlog_truncate`: a literal whose comment opener is followed by a line break is text, and a constant equal to the bare stem used only as data puts no log in play. First name the part `_follow` could not follow in the command at 3495341700. Controls: the commands at 3478805464, 3495235592 and 3495341700 pass; the 2026-08-19 program, a joined stem and an f-string on the stem are refused. Closes #26e2e76f. Test: .claude/rediacc_hooks/guards/test-block_roundlog_truncate.py.
- [x] **R20261223.4** `_findings` (`.claude/rediacc_hooks/guards/block_gate_contract_shell_write.py:567`) computes `_argument_only` once per run. The test counts `write_records` calls for a command with eight worklist calls and expects at most one script walk per run. Test: .claude/rediacc_hooks/guards/test-block_gate_contract_shell_write.py.
    (ticked) 2026-12-23T20:37:41Z by d778be9d: landed commit:05410545692a; test-block_gate_contract_shell_write.py red with 64 walks for 8 calls, rc=0 with 8
- [ ] **R20261223.5** Shape 3 of `_offending` in `block_effort_line_shell_write`: an unknown record that is only an argument of a script run by path no longer counts the marker name found in that script's own source. Controls: the commands at 3494647216 and 3494651374 pass with worklist.py modified; an unreadable program beside the marker name is refused. Closes #d1d0c8b5 with .4. Test: .claude/rediacc_hooks/guards/test-block_effort_line_shell_write.py.
- [ ] **R20261223.6** `--queue-set` (`.claude/hooks/stop/wl_cli.py`) prints, when the effort level changes, each staffing lane the new level no longer asks for, with its ready count. It blocks nothing. Test: .claude/rediacc_hooks/tests/test_wl_effort.py.
- [ ] **R20261223.7** `unread` (`.claude/hooks/stop/wl_report.py:294`) marks a silent capture read as `superseded` when an earlier capture of the same agent has substance and no SendMessage resumed the agent in between. A first silent report still blocks. Test: a new case file .claude/rediacc_hooks/tests/test_wl_report_silent_followup.py.
- [ ] **R20261223.8** After .1 to .7 land, re-count on the next window that holds stops at `on`. Record before and after for: turns opening with "LEASED TO A FINISHED WORKER" (204) and those naming an agent's second item, continues on unstaffed leases (about 76 of 211), round-log refusals of programs that write no log (4), `block_gate_contract_shell_write` timeouts (4), false effort-line refusals (2), unread blocks on silent follow-ups (2), and stop p50 at `on` (209.3 s before 17e17de95f). Test: none -- a measurement box.

### Critical Files for Implementation
- /home/developer/console/.claude/hooks/stop/wl_reportfold.py
- /home/developer/console/.claude/rediacc_hooks/guards/block_roundlog_truncate.py
- /home/developer/console/.claude/rediacc_hooks/guards/block_gate_contract_shell_write.py
- /home/developer/console/.claude/rediacc_hooks/guards/block_effort_line_shell_write.py
- /home/developer/console/.claude/hooks/stop/wl_checks.py
