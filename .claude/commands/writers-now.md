---
description: Drain the Promoted plans in agent/plans/QUEUE.md. One compiled survey sorts every open box into nine groups, with a judge only for the boxes no rule decides, and writes the code clusters by file and the live run order per target. The lead ticks the PRESENT boxes first, in one batch. One wave then starts the code writers in leases, a standing review-findings writer, and the live work of every target (bench, hostinger, VM fleet, production), run from the proof tree by one proof cycle beside the landings. Runners record evidence without committing; the lead commits the ticks in one batch right before the single gate run. GITHUB and TIME boxes are named once and carried through the PR, operator questions go in one batched ask, and the round ends with a numeric report. Free text after the command narrows it to matching plans.
argument-hint: "[ask] [filter: plan names or substrings, e.g. 'backup proxy'; omit for every unfinished Promoted plan; 'ask' asks for risk/permit rulings that unblock stuck boxes]"
allowed-tools: Bash(.claude/hooks/stop/worklist.py --list --open:*), Bash(.claude/hooks/stop/worklist.py --writers-now-survey:*), Bash(.claude/hooks/stop/worklist.py --survey-judge:*), Bash(.claude/hooks/stop/worklist.py --writers-now-start:*), Bash(.claude/hooks/stop/worklist.py --migrate * --all --plans), Bash(.claude/hooks/stop/worklist.py --migrate * --candidates), Bash(.claude/hooks/stop/worklist.py --plan-investigate:*), Bash(.claude/hooks/stop/worklist.py --plan-tick:*), Bash(.claude/hooks/stop/worklist.py --arm-from-survey:*), Bash(.claude/hooks/stop/worklist.py --armed-list:*), Bash(.claude/hooks/stop/worklist.py --live-proof:*), Bash(.claude/hooks/stop/worklist.py --box-audit:*), Bash(.claude/hooks/stop/worklist.py --add:*), Bash(.claude/hooks/stop/worklist.py --add-many:*), Bash(.claude/hooks/stop/worklist.py --lease:*), Bash(.claude/hooks/stop/worklist.py --update:*), Bash(.claude/hooks/stop/worklist.py --review-mark:*), Bash(git add:*), Bash(git commit:*), Bash(npm run login\:bench:*), Bash(git branch:*), Bash(git log:*), Bash(ls:*), Bash(sed:*), Bash(grep:*), Bash(date:*), Bash(uptime:*), Bash(nproc:*), Bash(python3 -c:*)
---

## The queue, gathered

- Branch: !`git branch --show-current`
- UTC now: !`date -u +%Y-%m-%dT%H:%MZ`
- Effort: !`sed -n '/^## Settings/,/^## /p' agent/plans/QUEUE.md | grep -E '^effort:' || echo '(no Settings section)'`
- Promoted progress (generated): !`sed -n '/queue:progress:begin/,/queue:progress:end/p' agent/plans/QUEUE.md`
- Live writer leases (every session's; the tag after the title names the owner): !`.claude/hooks/stop/worklist.py --list --open 2>/dev/null | grep -E '^\s*- \[>\]' | head -20 | grep . || echo '(none)'`
- Last survey (the baseline of the round's report): !`ls -t /tmp/writers-now/*.md 2>/dev/null | grep -v -e '-evidence-' -e '-seeds\.md$' | head -1 | grep . || echo '(none)'`
- Filter: `$ARGUMENTS`

## What to do

**This is the development tree's default order.** The development tree (the main checkout) always builds: the Stop hook names this command when Promoted plans have open boxes, and the round below is how they drain. It never waits on the landing tree, which babysits the one open PR, and pushes only as a backup.

**Drain, do not report.** The operator types this instead of a long prompt, and one invocation is measured by boxes ticked and commits landed. The rules of CLAUDE.md apply unchanged (rule 1 commits, rule 3 verification, rule 4 writer discipline).

Why the round is shaped this way, measured on 2026-11-16 after many rounds: 25 of 75 Promoted plans done, 1162 of 1397 boxes. Of the 235 open boxes, 25 were code, 9 were already present in the tree, 29 were GITHUB, TIME or OPERATOR boxes, and 172 (73%) were live runs: 63 bench, 25 VM fleet, 53 hostinger, 31 production. Earlier rounds staffed writers and left the live queue as a paragraph nobody ran, so the round now staffs a runner per live target in the same wave as the writers, and the work a lease cannot do is no longer the work nobody does.

### 0a. Own every idle session's work first

Before the round is recorded, the round takes over every idle session's open work, so it runs as one session (operator order 2026-12-01): `.claude/hooks/stop/worklist.py --migrate <me> --all --plans`. It re-tags the open, in-flight and deferred items of every candidate `--migrate <me> --candidates` lists, adopts each open plan those sessions own (a finished or box-free plan is refused, as with `--plan`), and prints one line per prefix and plan moved, with each predecessor's `HANDED OFF NEXT ACTION`.
Running it is the consent, so no question is asked. A session LIVE on this machine (the liveness check behind `--candidates`) is never adopted: it is absent from the listing, and the move refuses it again. A second run moves nothing. `--writers-now-survey` does not read the migrate output, so the lead adds each printed handed-off next action as a worklist item (`--add`) before step 0 runs, where an item added since the previous round is a seed of the round, and `agent/worklist/<me>.jsonl` and every adopted plan file are committed by name in the round's tick batch (section 7), after `npm run check:ci-plan-record -- --update` when a plan was adopted.

### 0. Compile the survey and record the round

Pick the round's path, `/tmp/writers-now/<branch>-<UTC stamp>.md`, and run the compiler with it: `.claude/hooks/stop/worklist.py --writers-now-survey <me> <survey path> [filter words]` (operator ruling ASKED:2026-12-04T05:47Z). No agent reads the queue: `wl_survey.compile_survey` classes every open box of the Promoted plans by a fixed rule order and writes the survey of step 1 into that path in about a minute. The same command records the round. It appends one row to `agent/ledgers/writers-now-rounds.jsonl` and writes four files beside the survey.
`<branch>-<UTC stamp>-seeds.md` holds the round's self-review seeds, `<branch>-<UTC stamp>-ready.md` the mechanical ready verdict of `wl_boxready.ready_boxes`, `<branch>-<UTC stamp>-armed/` one brief draft per held cluster, and `<branch>-<UTC stamp>-unsure.jsonl` the UNSURE rows. It prints the round id, the per-class counts, the startable clusters no item staffs yet, the live targets with no runner or hold, and the UNSURE list.
The seeds are what this session's own records surfaced since its previous round and the plan text alone does not show: the open items it added or updated, the `BLOCKED_BY:` items whose blockers have all closed, the per-commit review findings still open, the armed actions whose trigger fired since the previous round (listed first), and the "owed", "outside Owns" and "for the lead" lines of its sub-agents' reports (`wl_writersnow.collect_seeds`).
The compiler classes each seed in the survey's `## Seeds` table: a seed naming a box inherits that box's class, an `armed`, `unblocked` or `review` seed is mechanical, and a free-text seed is UNSURE. The row rides the round's tick batch (section 7); the verb commits nothing, and `--dry-run` writes the survey and the UNSURE file while recording nothing.

**An unchanged round is a skip round, with no agent and no writer.** The survey embeds a `state_sig`, a hash of every row's class, rule, blockers and binding, the cluster membership, each target's startable count and runner state, the seed ids and the unjudged UNSURE keys. When it equals the previous counting round's, no startable cluster is free, no live target is unstaffed and no UNSURE row is unjudged, the verb records the row as `compiled: true, skip: true` and says so. The round then ends at the report line of section 10: nothing is surveyed, judged or staffed. At most 9 skip rounds run in a row (`wl_writersnow.SKIP_CAP`, about three hours); the round after them is a normal one, and the verb lists every cached judgment to be judged once more.

**UNSURE rows are the only boxes a model reads.** A box no rule decides (an untagged box, a `[live]` box naming no single target, a conditional box, a READY box whose files already exist, a `[lead]` box naming a live target, a free-text seed) is UNSURE, and each row of the UNSURE file carries its box block, its candidate classes and the check that failed.
With a handful of rows the lead judges them inline. With more, one background `general-purpose` judge (read-only, on the strongest model the Agent tool lists: `fable` where it is offered, else `opus`, never `sonnet` or `haiku`) reads only the UNSURE file and the files its rows name, applies the class table and the six checks of step 1, and writes one `{"plan","sig","class","evidence"}` line per row to an answers file. The answers are recorded with `worklist.py --survey-judge <me> <unsure file> --from <answers.jsonl>`, or one row at a time with `--survey-judge <me> <unsure file> <plan> <sig> <class> <evidence>`.
They land in `agent/ledgers/survey-judgments.jsonl`, keyed on the plan, the box signature, the hash of the box block and the binding state, and the compiler replays each answer until that key changes, so a box is judged once and not once per round. **Judge before the final write.** After the answers are recorded, the same command runs again with the SAME survey path: that run is the round's final write, it reads the seeds of the same window, and its clusters hold the judged boxes. Writers and runners are staffed from the final write. The sure clusters of the first write may be staffed while the judge works, since a judgment never moves a box a rule already classed. The ledger is a record and rides the round's tick batch (section 7).

The row is also what the Stop hook reads: at effort `on` its `writers-now-due` check blocks while this session has no counting round in the last 20 minutes and a Promoted plan has an open box, standing down in the landing tree and the merge phase, so a round runs every 20 minutes without the operator typing this command (operator requests 2026-11-26 cut the hourly cadence to 30 and then to 20 minutes). A compiled round counts when its survey file embeds the row's `state_sig`; a skip round counts while the queue signature it recorded has not moved.
The same check also fires on capacity, whatever the clock says: while the roster counts fewer than 12 live writers (`wl_writersnow.CAPACITY_FLOOR`) and the current survey still holds startable clusters no open item names and no tick closed, it orders a REFILL from that survey with no new survey, naming the free slots and each unstaffed cluster. The same refill names, one `READY-<plan>` cluster per plan, every box `ready_boxes` finds ready that the survey left out of its startable clusters. A survey at least 5 minutes old (`REFRESH_GAP_MIN`) with no unstaffed cluster left, or with 5 of its boxes ticked since (`REFRESH_TICKS`), orders a new round once the queue has moved.
A review-finding cluster (`box none`) counts as startable work, staffed by a writer that commits on its lease's HEAD. Ahead of all of it, the check orders STAFF RUNNERS for every live target with startable boxes that is neither staffed nor held, instead of any new survey (*An empty round*, below). The older `--writers-now-start <me> <survey path>` still records a round whose survey an agent writes by hand; such a round counts only once its survey exists, was written after the round's start and differs from the previous round's bytes, and no skip applies to it.

### 1. The survey, in the required format

The round is every Promoted plan whose row is not `done`, in table order, narrowed by the filter words given to the verb. The compiler of step 0 writes the survey; the class table, the rule order behind it and the section list below are what it applies, and what a judge applies to an UNSURE row. Each row's evidence cell opens with the name of the rule that classed it (`2-github-only`, `5-binding`, `8-absent`, `judged:<rule>` for a cached answer), so a class that looks wrong is traced to one rule, and a wrong rule is a defect of `.claude/hooks/stop/wl_survey.py` to fix, never a reason to hand the survey back to an agent.
The verb's counts line is the baseline of the round's report. Nothing else starts until the compiler has written the survey, except the PRESENT batch of a previous survey (section 2).

Why the survey is compiled, measured: surveys written by an agent took 21 to 48 minutes each (2026-11-24) and re-read the whole queue every round, 736 open boxes on 2026-12-04, to re-derive verdicts the hooks already compute. On round a0485419 (2026-12-03) a `sonnet` surveyor named 6 startable boxes of which 3 were already written, carried a superseded box as IN-LEASE and held 6 startable ones; the stronger model found all of these from the same files. The lease logs, the landed trailers, the correction lines and the blocker classes it needed are now rules, and the supersession and mis-read ref it needed judgment for are the UNSURE rows, which is why the judge runs on the strongest model.

| Group | Meaning | Who takes it |
|---|---|---|
| CODE | real code or tests still to write | writers in leases (section 3) |
| PRESENT | the tree already holds the work; only the record is stale | the lead, first, in one batch (section 2) |
| LIVE-BENCH | a run against bench (`--config eu-bench`, bench Workers, D1 clones), including a box that names edge or stable only as where it runs | the bench runner (section 5) |
| LIVE-VM | a run on the local KVM fleet or an ops VM: `vm:check`, e2e-local, drills, lab boxes | the fleet runner |
| LIVE-HOSTINGER | a run on the hostinger machine | the hostinger runner |
| LIVE-PROD | a run against edge, stable or production: `release:local`, account Workers, D1, DNS | the production runner, when authorized |
| GITHUB | tagged `GitHub-only: CD`, `CI parity`, `native-runner` or `preview`, or a CI run on the PR head | named once, carried by the PR (section 9) |
| TIME | tagged `GitHub-only: soak`, or needs a data window | named once, carried by the PR (section 9) |
| OPERATOR | a decision or access only the operator has | the batched ask (section 9) |

**A GitHub wait is LIVE until a tag says otherwise** (operator ruling R2 of 2026-11-11: "The planner should really find no way to test/deploy locally to go with github.", which Design L of the plan reads as: no box goes to GitHub while a local route exists). A box names a GitHub wait when its text matches a phrase of `tiers.live.github_waits` in `.ci/config/proof-tiers.json` ("released", "after the merge", "CD", "nightly", a CI or ct-tests run), read through `wl_plandeps.box_github_wait`. With no valid `GitHub-only:` tag on its line or in a `(corrected ...)` line, it is LIVE and runs on a local route of its surface (`surfaces.<name>.local`: vm:check, hostinger, deploy_bench, the D1 clones, the e2e-local fleet); a box that names edge or stable becomes LIVE-BENCH through a recorded correction (section 2). A valid `Local-route:` correction makes it LIVE on the runners it names. A valid `GitHub-only: <kind> -- <why>` tag decides the group by its kind alone: TIME for `soak`, GITHUB for `CD`, `CI parity`, `native-runner` and `preview`. "Waits for the merge" or "a CI run" is therefore never a reason the survey gives for GITHUB on an untagged box. The tag grammar and LP8 are in docs/agent-reference/plan-records.md.

**`Needs:` says when a box can start** (agent/plans/PLAN-push-decoupling.md Design 3). An indented `Needs: none|bench-deploy|verified-vmcheck|pushed-head` sub-line under a box, read through `wl_plandeps.box_needs`, names what it waits for. `none` is provable from a lease or the main checkout as it stands; `bench-deploy` waits for the branch's code on bench; `verified-vmcheck` for a VERIFIED vm:check receipt on the tree; `pushed-head` for the branch tip on origin. With no line the value is derived: a valid `GitHub-only:` tag gives `pushed-head`, and a `Local-route:` correction the class of its runners (`deploy-bench`, `bench-cli`, `d1-migrations`, `deploy-proxy-bench` and `enterprise-bench` give `bench-deploy`; `vm-check`, `hostinger` and `e2e-local` give `verified-vmcheck`; `www-local` gives `none`). A box with neither a line nor a tag is `none`.

The survey records the value in each box's row, and the wave routes by it. A `none` box starts at once, a CODE box with its writer and a LIVE box with its runner, without waiting for a landing, a receipt or a push. A `bench-deploy` box runs after the bench runner's deploy_bench step, and a `verified-vmcheck` box after the round's `vm:check -- --changed` reads VERIFIED. A `pushed-head` box waits for the batch's push and is named once with the GITHUB boxes. `wl_boxready.ready_boxes` (the IDLE CAPACITY block) holds `[writer]` boxes the same way.

`LP-<target> [live]` boxes are read mechanically, through `wl_liveproof.lp_boxes` and `parse_accept` (`.claude/hooks/stop/wl_liveproof.py`), which are exact. Every other tag is a hint. A writer's or runner's report overrides the survey: code found already present moves that box to its LIVE group, or closes it when the code was the whole box. The survey folds in `worklist.py --box-audit <me> --live-owed`, the boxes whose code landed and whose live or operator half is owed.

**Whether a `[writer]` box waits is mechanical, not the survey's reading.** The ready file of step 0 is the verdict, and the rule behind it is `wl_plandeps.Graph.box_blockers` under `wl_boxready.writer_clear`. A box with its own `Depends on:` line waits for exactly the boxes it names. A box with none waits on its plan's `Depends-On:` prerequisite only while that prerequisite still holds writer work: a prerequisite whose remaining open boxes are all `[live]`, `[lead]`, `[operator]`, post-merge, GITHUB or TIME has landed its code and satisfies `Depends-On:` for downstream `[writer]` boxes, while downstream live boxes still wait for it (an untagged open box of the prerequisite still holds, failing closed). None of these holds a READY box: a shared file (`schema.ts`, the next migration number, `en.json`, a locale file, `router.tsx`) merges the boxes into one cluster or orders them inside one writer, and the lead renumbers a migration at landing; a tick still owed on a landed prerequisite box is a PRESENT row for the lead's batch (section 2), not a blocker; an open `[lead]` box is the lead's own work. Rounds 1148Z to 1414Z of 2026-12-02 held FP1-FP3, BU1-BU6, PC3 and PC5 for those reasons while the machine named them ready, and the 1414Z survey dropped them; the Stop hook's refill now names any READY box a survey leaves out (`wl_writersnow.missed_ready`). A prerequisite outside the round still skips a plan's held boxes unless they carry a `DEPS-WAIVED:` ruling.

**READY is not yet startable: the ready file reads plan text, and the survey reads the trees.** `wl_boxready` sees no lease, no landed trailer and no correction line, so a READY row can be work already written, and a HELD row can be work nothing holds. On round a0485419, 48 READY boxes outside the excluded plans came down to 5 a first survey called startable, and 3 of those 5 were already written. The survey therefore sorts every `[writer]` box and every untagged code box into one of the classes below before it names a cluster, and only the first is startable.

| Class | The box is in it when | Who takes it |
|---|---|---|
| CODE-START | no lease commit and no landed commit carries its trailer, no correction retires it, and every blocker is closed or landed | a writer in a lease (section 3) |
| IN-LEASE | an unlanded lease commit carries its `Plan-Box:` trailer, in the lease's console log or in the log of a submodule inside the lease | the lead lands the lease; a dependent box is armed behind that landing |
| LANDED-UNTICKED | a commit on the branch carries its trailer, or a submodule commit that is an ancestor of the committed gitlink does, and the box is still open | the lead, in the batch of section 2: the row says `local` or `live` from the accept's own command, never from the audit's `live-owed` label, which only means the investigation row is `partial` |
| CLOSED-BY-RULING | a `(corrected ...)` line under the box says superseded, retired or closed by a ruling | the lead closes the box with the ruling as evidence; a lease holding its work is not landed |
| HELD | a blocker box is open with no landed code; or a spike whose no-go stops the plan has not run; or a conditional or contingency box's trigger has not fired; or the box text names an open live box it comes after ("After L1") | armed behind the blocker (section 10 of the survey file) |
| CODE-LEAD | a `[lead]` box, a verify-only box with no file to edit, or an edit under `agent/**` | the lead, with no lease; the path is read from `git ls-files`, because a ledger a box names may live under `docs/` and then belongs to a writer |

**Six checks before a box is called startable**, each with its result in the box's evidence cell:

1. **Lease logs, submodules included.** For every tree under `.claude/worktrees/`, the commits its HEAD holds that the main HEAD does not, and the same for each submodule inside it (`private/account`, `private/renet`, `private/elite`) against the main checkout's submodule. A trailer with no `cherry picked from` line on the branch is IN-LEASE. A lease whose only dirt is ` M private/<sm>` holds a committed submodule, not a writer in flight.
2. **Landed trailers, submodules included.** `git log <merge-base>..HEAD` and each submodule's log, read by `%(trailers:key=Plan-Box)`. The commit's subject is read too: a trailer on a commit that only parks or prepares the work leaves the box behind its blocker.
3. **Correction lines.** Every `(corrected ...)` line under the box and under each of its blockers. "Superseded" and "Closed by the ruling" retire a box and release its dependents; "Narrowed" changes the scope the brief quotes.
4. **Blockers resolved, not copied.** For each `waits on X (open)` of the ready file, X's own class decides: X LANDED-UNTICKED makes the dependent CODE-START with "the lead ticks X" as its unlock, X IN-LEASE arms it behind the landing, X CLOSED-BY-RULING releases it. A reason naming something that is no open box of the plan (a bare `#BU3` after a qualified `PLAN-y.md#BU2` is read as a same-plan id) is a parser hold: the box's `Depends on:` clause is read by hand, and the defect goes under `## Findings`.
5. **Tracking items.** A `tracked by #<id>` hold stands only while that item has a live worker. An item whose last note says its worker finished, or that has not moved for a day, holds nothing, and the box is re-read from the tree.
6. **Absence.** The files the box names and its accept's test file are looked for in the main checkout and in every lease before the row says CODE-START.

**The survey file has these sections, in this order**, because the 2026-11-16 survey in this shape was the first one the round could staff directly from:

0. `## Staffing`, at the top: one row per live target, `target | startable | runner item or hold reason` (target `bench`, `hostinger`, `vm` or `prod`), the startable count read by the rules of *An empty round* and the runner column read from the worklist at survey time. The Stop hook reads the startable counts from this table when it is present (else it derives them from section 1) and always derives staffed or held from the items themselves.
1. One table per plan: `sig8 | box (first 60 characters) | group | needs | evidence or command (file:line)`. The group cell writes the nine-group token first and the class behind it when the class says more: `CODE (CODE-START)`, `CODE (HELD)`, `PRESENT (IN-LEASE)`, `PRESENT (LANDED-UNTICKED local)`, with `, judged` on a cached answer. The Stop hook reads the first token, so a held box reads as CODE and a leased or landed one as PRESENT; an unjudged row reads `UNSURE (<candidates>)` and belongs to no group.
2. `## Totals`: one count per group and the total.
3. `## Audit fold-in`: the `--box-audit --live-owed` rows and any group they change.
4. `## CODE boxes clustered by shared files`: one cluster per file-disjoint writer (`CL-A`, `CL-B`, ...), each naming its boxes with signatures and the exact files it touches; split into "startable now" and "blocked behind live boxes", the blocker named by signature. The section opens with the lead's unlock steps in order: the finished leases to land (submodules first), any lease that must not land, the landed prerequisites to tick, and any dependency line to repair. Each startable cluster carries an `unlock` cell naming the one step it waits for, or `none`. Every READY box of the ready file sits in a "startable now" cluster or carries one of the other classes with its evidence (PRESENT, IN-LEASE, LANDED-UNTICKED, CLOSED-BY-RULING); a "blocked behind" cluster holds only HELD boxes, each blocker re-derived by check 4. Plan-close and ledger-only edits form a lead cluster with no lease.
5. `## LIVE run order per target`: one numbered list per target (LIVE-VM, LIVE-BENCH, LIVE-HOSTINGER, LIVE-PROD), each step naming its box signatures and the command that runs it, shared setup first (one deploy_bench, one branch-renet provision, one `vm:check -- --changed`), read-only before mutating, destructive last, `LP-<target>` receipts last per plan.
6. `## GITHUB` and `## TIME`: the signatures, each with what settles it (the run, the merge, the window and its date).
7. `## OPERATOR items (verbatim)`: the box text quoted, plus the probed items that turned out not to be operator-only.
8. `## Findings`: stale box text, measured gate results, and the PRESENT signatures in one line.
9. `## UNSURE`, then `## Seeds`: one UNSURE row per box no rule decides (`key | candidates | failing check`), and one row per seed of the round (`id | kind | ref | class | text`). An UNSURE seed is judged like a box, under the plan name `seed` and its seed id.
10. `## Armed`: one row per distinct blocker, `blocker | dependent sigs | trigger | brief draft path`. A CODE cluster "blocked behind" a box maps to `BOX:<plan>#<sig8>`, a LIVE step maps through `NEEDS:<value>`, and each draft is written to `/tmp/writers-now/<stamp>-armed/<blocker-sig>.md`. A seed of kind `armed` (a hold whose trigger fired since the previous round) is classified CODE or LIVE like any other seed and is the first work of the round.
11. `## Bottlenecks`: one row per shared dependency that gates the round's work (ci:quick, vm:check, the release gates, a receipt, a flaky guard), `dependency | runs since the previous round | wall per run | cost (runs times wall) | why it reran | open speed-up box or item`, read from the run logs and receipts rather than estimated. A rerun caused by something unrelated to the change (a flap, a race, a record-only commit judged as full) is named as a finding with its exact output (CLAUDE.md rule 2, *Speed up the bottleneck, in parallel*; evidence of 2026-11-28 in agent/plans/PLAN-ciquick-gate-contract.md).

**Nothing is copied forward.** Every survey re-derives each held cluster's blocker and each live target's runner status from the tree and the worklist as they stand, rather than carrying a previous survey's table. A held cluster names its blockers as `BOX:<plan>#<sig8>` tokens (or bare signatures) on its line, and a cluster whose every blocker box has closed is startable, in this survey and at the hook (r77 to r81 carried the same held tables forward five rounds running while nothing re-checked the blockers).

### An empty round

A round is empty only when every group is staffed or held: every startable CODE cluster has a writer, and every live target with startable boxes has a runner or a fresh hold. "No startable cluster" alone is not an empty round. On 2026-11-27 the Promoted queue held 347 open boxes (56 CODE, every cluster held; 104 LIVE-BENCH, 52 LIVE-VM, 40 LIVE-HOSTINGER, 34 LIVE-PROD), and rounds r77 to r81 each closed as "no startable cluster" with no runner staffed for about six hours, so the box count did not move.

A live box is startable for its target by its `Needs:` value: `none` for every target; `bench-deploy` for bench, whose runner deploys first; `verified-vmcheck` for the VM fleet, whose runner runs `vm:check` first, and for the other targets only once a VERIFIED vm:check receipt covers HEAD (`wl_boxready.vmcheck_admits`); `pushed-head` never. Production counts as held by default, since no record the hooks can read holds a standing production authorization; a `runner:prod` item staffs it under one.

The worklist tokens (`wl_writersnow.RUNNER_TOKEN_RE` and `HOLD_TOKEN_RE`), on items of this session:

| Token | Item state | Effect |
|---|---|---|
| `runner:<target>` | open or leased | staffs the target while the item's worker is live or the item moved in the last 45 minutes |
| `runner-hold:<target> until:<clause>[,<clause>] -- <reason>` | open, deferred or leased | holds the target until every clause resolves (24 h cap), then the hold is released and counts as unstaffed |
| `runner-hold:<target> -- <reason>` | open, deferred or leased | prose-only hold: counts for 120 minutes after the item's last update, then expires; `--update` renews it |

Clauses: `lease:<id>` (the lease landed), `commit:<sha>` (an ancestor of HEAD, or cherry-picked onto the branch), `item:<id>` (the item closed), `box:<plan>#<sig8>` (the box ticked). A clause the hook cannot read keeps the hold and says why. A released hold prints the ready `worklist.py --tick <me> <id> '<evidence>'` line. Staffing is not a lead decision: the FLOOR check `ready-unstaffed` blocks at every level until each startable cluster has a lease writer and each live target has a `runner:<target>` item or one of these holds, and its message is the one staffing order (cluster ids, sigs, files and lease command, the proof-cycle line per target, and the two exits).

The target is one of `bench`, `hostinger`, `vm` or `prod`. The token goes in the item's `--add` text: the hook also reads the last note and the lease note, but a later note or an auto-lease overwrites those (measured on r81, where the bench runner's `runner:bench` note was replaced by an auto-lease line), and a token followed by an item id (`runner:vm #b201a49d`) cites another item and staffs nothing. While a target with startable boxes has neither token, the Stop hook's `writers-now-due` check orders STAFF RUNNERS for it, naming its startable count and the survey list to brief from, ahead of any new survey; a new survey is due only once every CODE cluster and every such target is staffed or held. A hold is a reason, renewed with `--update` while it stays true, never a way to park a target.

Each runner's brief (section 5) carries at least: the survey path and its section 5 list for the target; read-only steps before mutating ones; the evidence file `/tmp/writers-now/<branch>-<stamp>-evidence-<target>.md`; no tick and no commit by the runner; no production data wiped; no VM fleet run beside `ci:quick`.

### 2. PRESENT boxes and corrections first: the lead, one batch

PRESENT boxes are free progress that earlier rounds skipped while staffing writers. Before the wave starts, the lead takes every PRESENT box of the survey: checks the cited evidence against the tree (rule 3), then `--plan-investigate <me> <plan> <sig> present <kind>:<token> -- <evidence> --write` (pointer kinds: `blob`, `tree`, `commit`, `ancestor`, `fileline`, `gate`, `plan`, `trap`), then `--plan-tick <me> <plan> <sig> '<evidence>' --write`. A box whose evidence does not hold returns to its real group.

The same batch works the survey's unlock steps, because the CODE-START clusters that name one wait for it. Each finished lease of the IN-LEASE rows is landed (section 8), each LANDED-UNTICKED row with a `local` accept has that accept run and its box ticked with the landed sha, and each CLOSED-BY-RULING box is closed with its ruling while its lease stays unlanded. A LANDED-UNTICKED row with a `live` accept joins its target's run order instead.

The same batch arms the survey's `## Armed` rows: `.claude/hooks/stop/worklist.py --arm-from-survey <me> <survey path>` turns each row into one worklist item, one brief under `agent/<me8>/armed/` and one arm, validating every row before writing any. The briefs are committed with the batch, and the Stop hook then starts each dependent cluster when its trigger fires, with no wait for the next round.

The same batch writes each bench correction: the box line stays byte-identical so its signature holds, with a `(corrected ASKED:<minute>Z) <bench form>` line under it. A clause bench cannot prove is named in its own box, never dropped. These plan edits stay uncommitted with the rest of the tick batch (section 7).

### 3. The writer roster: CODE clusters

Each box's signature and label are read together from the box parser, `wl_planrec.open_boxes` (`(line, raw, body, sig)` per box) or the `worklist.py` listing. `open_sigs` in `.ci/config/plan-boxes.json` is a sorted set, never a parallel list: zipped with a plan's `- [ ]` lines it pairs the wrong signature with each label, and that reached real briefs.

One writer per startable cluster of the survey, and every startable cluster staffed in the same wave, never thirds of a plan: boxes sharing a file go to one writer, and a plan with only live boxes gets no writer. The clusters are presumed independent unless their file lists in section 4 overlap, so a cluster is never held back to keep the wave small; two clusters whose file lists overlap merge into one writer or a chain. A writer takes 1 or 2 boxes (the brief section below), so a cluster of more boxes becomes a chain of writers over the same files: the next one starts when the previous one's report has landed, because two leases over one file only meet at a conflicted pick. A brief's `Owns` names those files even past the plan's own `Owns:` line, because a box outside that line otherwise goes undone. Boxes of different plans that share a file go to one writer under the plan holding the most of them. A blocked cluster is queued (section 6) behind the box that blocks it.

**The roster**, read before the wave: there is no writer limit and no tree limit (agent/plans/PLAN-unlimited-writers.md), so the harness's own concurrent-subagent ceiling (20 when last measured) is the only bound. Live runners hold no tree but count against that ceiling. The wave takes, in this order: up to four live runners (section 5), one review-findings writer per file cluster of open findings (section 4, at most four), then one CODE writer per remaining startable cluster, all of them in one message. The target was raised twice by the operator requests of 2026-11-26 (a floor of 6, then 8, then 12): the roster stays at or above 12 live writers (`wl_writersnow.CAPACITY_FLOOR`) while the survey holds startable clusters, and the floor is where the Stop hook's REFILL fires, never a cap on the wave. Each finished tree is collected by `--id` as its report lands (`./run.sh worktree leases`), and its slot is refilled at once from the current survey's next unstaffed cluster or the next link of a chain, with no new survey and no wait for the rest of the wave.

The route is `isolation: "worktree"` on the Agent call, which reaches a lease through the harness's create hook: a detached tree under `.claude/worktrees/<id>` at the development branch's tip (the branch of the tree the session runs in, stacked on the landing branch when a landing tree exists), submodules at their gitlinks, dependencies seeded. Uncommitted work in the main checkout is not in it. Which writer gets a lease is not asked (`block_settled_questions`). Separate leases cannot corrupt each other: `block_plan_concurrency` turns an `Owns` overlap into a note for an isolated spawn (an exclusive plan's mutex still refuses an isolated spawn whose Owns overlap it), and a clash surfaces as a cherry-pick conflict at landing, where the lead re-reads the file whole and matches its hunks to each report.

Model: `sonnet` when the boxes implement against an existing oracle (ports, tests, sweeps, translations); `opus` when they create the oracle (a new gate, guard, schema or design). Never `haiku` for writes. A plan's `Concurrency: exclusive` is no reason to hold a writer back: it is started anyway, and `block_plan_concurrency` decides.

**The writer brief is small by design** (agent/plans/PLAN-drain-throughput.md, Design B). Writers stalled on model responses for 50.8 of 73.2 active hours overnight on 2026-11-24, at a median context near 113k tokens, so the brief is cut to keep the context short and the turns few:
- **1 or 2 boxes per writer**, never more. Two boxes only when they share files and each is small; a box with a long accept or a wide file set goes alone.
- **A context budget.** The brief quotes the box text, the files, the accept command and the few lines of the plan a box depends on, and nothing else: no plan pasted whole, no survey pasted. A writer reads a file by the range it needs, runs one verify command per step, and finishes before its context grows large; work left over goes in the report as an `owed=` clause for a fresh writer, never into a longer turn.
- **One verify command per step.** The command is `npx tsx scripts/ci-runner/verify-changed.ts --changed` (PLAN-drain-throughput.md DT6): it maps the lease's changed files to their vitest and pytest targets and a typecheck of the touched packages, and replaces a hand-picked chain of test runs. A box whose accept names one narrow command (`npm run ci -- --narrow` or the named test) runs that one instead, and a writer never strings several runs of the same kind together.
- **The prose rules that refused 37 of 84 commits** (the prose-style guard at commit time, `docs/agent-reference/prose-style.md`): no first or second person in prose, commit messages included, so the work is the subject. R18: a line runs to a period, so a long sentence stays on one line and is never hard-wrapped narrow. R19: no uniform narrow wrap, so a paragraph is never reflowed to one width. The check before the commit is `.ci/scripts/quality/check_prose_style.py check <file>` on each prose file touched.
- **The report shape `worktree land <id> --run` reads** (DT12): the commits in cherry-pick order per repo (submodule commits first, then the console's), every command with its rc, the files touched, and one `TICK` line per box. The grammar is under the template below.

Each brief stands alone, because the writer sees nothing else. Its first two lines are load-bearing for the guards. `Owns:` is comma-separated globs; a prose line is not read, and the refusal says so. A planless brief opens `Plan: none -- <reason>`, which serves no plan whatever items the brief names:

```
Plan: agent/plans/<PLAN-file>.md
Owns: <the plan's Owns: globs, verbatim, plus each file these boxes touch past them>

PR-TASK <the plan's epic id>, repo <repo root>. Boxes (this writer's share, 1 or 2, with signatures):
  <sig> <label>
  ...
Prerequisite in this round: <PLAN-x.md, or "none">.
Survey: </tmp/writers-now/...md>, a hint; the tree decides.

Boundary: only the files named by Owns above, plus the outputs of the one generator the Rules below admit. Any other file is not edited: the exact change goes into the report for the lead.

Implement each box and run its acceptance command. A box the tree already holds changes nothing:
cite file:line or the commit, and run the command that proves it. A box whose remaining half is a
live run, a pipeline or a decision is not attempted: name the exact command or question.

Rules: no git checkout, restore, stash, clean, reset; no regenerate or sync script (name it for the lead instead), except the one generator the lease's own commit-policy hook names for the commit in hand (`npx tsx scripts/gen/gen-docs.ts --write` for a stale doc region, `npm run generate:cli-contract -w @rediacc/cli` for a stale CLI contract): run it in the lease and commit its outputs, because the hook refuses the commit without them (2026-11-10: three writers stopped short or packed new modules into one file to avoid it); never vitest from the repo root; no inline suppression. This tree is a lease:
  - commit on the detached HEAD with `git commit -F <msg> -- <paths>`, the message written to a
    `mktemp` path in a separate call, a `PR-TASK:` trailer and one Plan-Box trailer per box the
    commit serves (the lease commit-msg hook and `land` refuse without):
      Plan-Box: <PLAN-file>.md#<sig8> clauses=<C1,C2,...|all>
      Plan-Box: none -- <reason, at least 12 characters>
    and a `Release-Note:` trailer, one customer-facing sentence when the commit changes what a customer sees, else `none -- <why>` (the commit-msg hook refuses a feat or fix on a customer path without one, and `land` refuses any commit without one);
    never push, never touch `agent/**` or a gitlink, never switch or create a branch;
  - a lease that only makes sense with another one says so in its commit trailers, which the batch landing reads: `Depends-On-Lease: <lease id>` (one line per lease, on any commit of this lease) keeps this lease unpicked while that lease is deferred or unlanded, and `Land-Group: <name>` (the same name on every lease of the group) lands the group whole or not at all; the brief names the id or the group when either applies, and a lease the brief names neither for carries neither;
  - each git command is its own simple Bash call, with no `;`, `&&`, pipe or redirect in the same command, `git -C <lease>` in place of `cd ... &&`, and the exit code read from the tool result rather than `; echo rc=$?`, because the harness refuses a compound command naming git inside an isolated worktree;
  - one verify command per step: `npx tsx scripts/ci-runner/verify-changed.ts --changed` once it exists (DT6), else `npm run ci -- --narrow` or the named tests; ci:quick, vm:check and live_proof record refuse a lease;
  - prose: no first or second person; a line runs to a period (R18) and is never hard-wrapped narrow or reflowed to one width (R19);
  - Python tests run with `PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest <files> -q` (neither
    the system python3 nor .venv has pytest, and `-p no:cacheprovider` fails on the repo's cache_dir); a lease is seeded with that binary, and one without it runs the main checkout's copy by absolute path with the lease as the working directory;
  - the commit shas go in the report; the lead lands them. A result worth keeping goes in a commit or
    the report, because GC deletes the tree's ignored output with the tree.
  - each commit is reviewed: about a minute after it, a later Bash call's hook note names its record (`review <sha8> (console): findings, ...`). Before reporting, read the record of each commit and fix its high and medium findings in this lease, in a follow-up commit carrying one `Fixes-Review: <finding id>` trailer per finding it fixes; the lead's landing pick marks those findings fixed by the landed sha (the post-bash hook `review_commit.py` reads the trailers), so this tree never runs `--review-mark`. A finding judged no defect is not marked: it goes in the report as `NOT-A-BUG <id> <path:line evidence>` for the lead, and a high one always does;

Report, in this order, because `worktree land <id> --run` reads it: the commits in cherry-pick order per repo
(`<repo>: <sha> <subject>`, submodules first), every command run with its exit code (`<command> rc=<n>`), the files
touched, then one TICK line per box signature, the line the lead's tools read (`wl_planbox.parse_tick`):
  TICK <PLAN-file>.md#<sig8> <done|present|partial|untouched|blocked> commits=<lease shas|-> landed=<C1,C2|all|-> owed=<C3:live,C4:operator|->
    close: <the exact command or question that closes what is owed, or "nothing">
and one line per review finding of this tree's commits: `FIXED <id> by <lease sha>` for a `Fixes-Review:` trailer, `NOT-A-BUG <id> <evidence>`, or `OPEN <id> <why>`.
For example:
  TICK PLAN-rediaccfile-unprivileged.md#afa91934 partial commits=ec099603d landed=C1 owed=C2:live
    close: worklist.py --live-proof <me> agent/plans/PLAN-rediaccfile-unprivileged.md afa91934 --write --tick
```

**Linked leases.** When one cluster describes or builds on another cluster of the same wave (the docs of a behaviour another writer is changing, a caller of a function another writer adds), the lead writes the link into the brief, because the batch landing defers leases one by one and would otherwise land the half that no longer holds (2026-12-04: a docs lease landed while the two code leases it described were deferred on conflicts). A lease that needs another one landed first is briefed `Depends-On-Lease: <that lease's id>`, set once the other writer's lease id is known, and the leases of one ruling or feature that must not land apart are all briefed the same `Land-Group: <name>`. `./run.sh worktree land --batch-all` then defers a dependent while its dependency is deferred or unlanded, lands a group whole or takes it back whole, and names the lease that held each one in a `deferred:` line.

**Track** every agent of the wave (writers, the review writer, runners) in one `--add-many <me>` call, one line per agent naming its plan or target and its box signatures (a runner's line carries `runner:<target>`), and lease each to the real agent id only after the Agent call returns it (`--lease <me> <id> +120 worker:<agent-id>`). `--plan-investigate` each CODE box when its writer starts.

### 4. The standing review-findings writer

Every landed commit is reviewed, and its findings are fixed before merge. One session spent many rounds closing one to three findings at a time between waves; the round now keeps one standing follow-up writer per file cluster of open findings, budgeted in the roster (section 3). At the wave's start the lead groups the open per-commit findings of this branch (the review hook's notes, `agent/reviews/<branch>/`) by the files they name; each cluster gets one lease writer with the brief above, `Plan: none -- review findings of landed commits`, an `Owns:` of the cluster's files, and the finding ids with their text. Findings of a commit landed during the round join the running writer of their cluster by `SendMessage`, or start the cluster's writer when none runs, never held for the next round. Its fix commits carry `Fixes-Review: <id>` trailers, and the landing pick closes each named finding by itself: the post-bash hook (`review_commit.py`, PLAN-drain-throughput.md DT10) marks it `fixed <landed sha>` and prints the line, or prints the refusal with the manual `worklist.py --review-mark <me> <id> fixed <landed sha>`; a finding that is no defect closes `not-a-bug` with the evidence, by the lead.

### 4a. The speed-up writer for the worst bottleneck

The survey's `## Bottlenecks` table names the round's costliest shared dependency. Unless a speed-up writer for it is already live, the wave staffs one lease writer on it, beside the code writers and the live runners and in the same message, never after them: its brief names the dependency, the measured cost, the open box or finding that carries the fix (agent/plans/PLAN-ciquick-gate-contract.md for ci:quick), an `Owns:` disjoint from every other writer, and an Accept with a control that fails without the change. Urgent work keeps its own path and is never held for the speed-up, and the speed-up is never queued behind it. A gate loop that has held a production fix for over an hour goes to the operator as one question (push with the operator's own `!` command, or cycle again) rather than another cycle.

### 5. Live runners, in the same wave

Every round covers every live target its rules admit, in the same message as the writers: bench, hostinger and the VM fleet (its `verified-vmcheck` boxes after a VERIFIED `vm:check`, below) through the one proof cycle named next, and production through a runner of its own after its receipts and authorization. A target with open boxes that neither the cycle nor a runner covers in the round is a defect of the wave, named in the report with the rule that held it back. A runner's `vm:check` evidence covers the development branch only: the landing PR's push needs its own receipt, recorded in the landing tree. A runner edits no tracked file, so its brief opens `Owns: none -- live runner <target>` and holds no plan. Agent type: `account-dev` for bench, `ops-vms` (or `e2e-local` when the list is mostly suites) for the fleet, `general-purpose` for hostinger and production; model `sonnet`.

**The proof cycle is the runner route** (`agent/plans/PLAN-proof-tree.md` D7). Live tests run from the proof tree, the detached sibling `<checkout>-proof` frozen at one snapshot of the development tip, beside the landings and never in the checkout the writers land in. The survey's startable live boxes (the VM fleet list, bench, hostinger) are collected into one `./run.sh worktree proof cycle --me <me> --targets vm,bench,hostinger [--at <sha>]`, typed once per round in the main checkout in the same message as the writers, rather than run one by one by separate runners. The cycle re-syncs the proof tree to the development tip, runs the pinned `npm run vm:check -- --commit <snapshot> --changed` there, deploys bench from the same snapshot, then runs the live targets independently, each box recorded from the proof tree with `live_proof record --write --ledger-root <main checkout>`, so the ledger rows land in the main checkout while every byte under test comes from the snapshot.
It prints one `step <name> rc=<n>` line per step, a ready `--plan-tick` line per VERIFIED row and the one combined commit line, and it commits nothing. A red freeze, vm or bench step stops the cycle and goes in the report with its log path; a red live target leaves the others running. Leases refuse `vm:check` and `live_proof record`, and the cycle refuses the main checkout's own tree, so the proof tree is the one place a live test runs. A box the cycle cannot reach (production, which runs only under its own authorization and outside the live-proof ledger, and a box needing a machine another target owns) keeps a single runner with the brief below, and the one-machine rule applies to it unchanged.

**A running land is never a hold reason.** The snapshot is frozen, so a land, a tick batch, a gate run or a writer's report in the main checkout changes nothing the cycle reads. The cycle's freshness check (`worktree_proof.assert_fresh`) holds `proof_tree.max_behind` of `.ci/config/proof-tiers.json` against the commits that touch a proof surface, not against every commit, so a large batch of record, plan and docs commits landed mid-cycle leaves the snapshot fresh; `./run.sh worktree proof status` prints both counts. A target is therefore never held because a land is running or is about to start, and a cycle is never delayed until the landings finish. One limit stands: `assert_fresh` still refuses a snapshot that sits more than `proof_tree.max_behind` (20) surface-touching commits behind the tip, so a land of that size does stop the cycle's re-check, after which the cycle re-syncs the snapshot with `./run.sh worktree proof` and runs again.
The only valid hold is per box, with the reason "its code is in unlanded lease N", naming the box's signature and the lease: that box waits for its landing and joins the next cycle, and every other box of the target runs in this one. A `runner-hold:<target>` item stands only when every startable box of the target is held that way, and its reason lists each box with its lease.

**One machine, one runner.** Two runners never touch the same remote machine at the same time, and no lock enforces it, so each brief names the machines it owns and forbids the others: the bench runner owns the bench Workers, the bench D1 and R2 resources and the bench machines; the hostinger runner owns the hostinger machine, reached through `eu-bench` (and `eu-remote` for `backup schedule` and `strategy bind`); the fleet runner owns the local VMs; the production runner owns edge, stable and the production Workers. A box needing two runners' machines goes to the later one in the run order, after the earlier one reports.

**Bench, hostinger and production start at once** (standing operator order, 2026-11-05: bench and hostinger are open to every agent at any time), beside writers, gates or a fleet run, and never wait for a landing, a push, a merge or an operator answer, nor for a gate, with one exception: a `release:local` step builds on this machine, counts as a gate in section 6, and so waits for any gate that is running and runs alone. Hostinger runs without asking, and provisioning restarts its services. Production data is never wiped; a restore test's temporary `-rt` copy is the only deletion, and `repo list` and `backup usage` are compared before and after each step. The production runner starts only under a standing authorization for the round (an operator answer with `ASKED:<minute>Z`, or a `feedback` memory that rules it, such as eu deploys and local releases); it records the rollback version and each D1 bookmark before every Worker deploy, a stable deploy carries `RELEASE_ASKED`, and destructive steps run last. Without the authorization its list goes into the report's OPERATOR lines instead.

**The fleet runner shares the local machine** with writers and gates (section 6), so it starts with the wave but works its list in two halves, and its `verified-vmcheck` boxes only after the round's own `vm:check -- --changed` reads VERIFIED: lab boxes on ops VMs that are already up first, and each `vm:check` or e2e-local run only once `uptime` reads below `nproc` and no gate runs. A step the load holds back goes in its report as untouched, and the lead resumes the runner with `SendMessage` after the gate run.

Each runner's brief stands alone:

```
Plan: none -- live runner <target>
Owns: none -- live runner <target>: runs from the proof tree, records to the main checkout, edits no tracked file

PR-TASK <epic id>, repo <main checkout root>, proof tree <the last stdout line of `./run.sh worktree proof`>,
branch <branch>, lead session <me>. The cycle below is typed in the main checkout; any other command
that builds, deploys or tests the tree's code runs with the proof tree as its working directory.
Target: <bench|hostinger|VM fleet|production>. Machines owned: <names>. Machines forbidden: <the
other runners' machines>. Profile: <`--config eu-bench` | hostinger through eu-bench | ops VMs | the
deploy skill's bws profiles>; bench login is headless (`npm run login:bench`).
Survey: </tmp/writers-now/...md>, section "LIVE run order", the <target> list.
Authorization (production only): <the ASKED line or memory that rules it>.

Boxes, in this order (shared setup first, read-only before mutating, destructive last):
  1. <sig8> <plan> <label>: <command>
  2. ...

Commands this target uses (each one as its own background call, read to completion; no polling loop):
  - the proof cycle:    ./run.sh worktree proof cycle --me <me> --targets <vm,bench,hostinger> [--task <epic id>]
                        (the route for every box it reaches; the lines below serve a box it cannot)
  - bench deploy:       PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench --region <eu|us|asia>
  - enterprise proofs:  ./run.sh enterprise proof <add|routing|signer|release|replay|proxy|cost|region-loss|remove|keys> --bench
                        (ENTERPRISE_PROOF_BWS_PROJECT set to the enterprise bws project id)
  - LP-<target> boxes:  .claude/hooks/stop/worklist.py --live-proof <me> <plan> <sig> --write
  - VM proof:           npm run vm:check -- --commit <sha> --changed
  - drills:             PYTHONPATH=.ci python3 -m rediacc_ci.drills.<name>
  - e2e on the fleet:   rediacc_ci.env.create_e2e_env, then rediacc_ci.testrun.e2e (the e2e-local recipe)
  - edge release:       npm run release:local -- --channel edge [--workers-only --regions <list>] (production only)
  - box-specific:       <the command the box names>

Recording, and nothing else written:
  - before a box's run: .claude/hooks/stop/worklist.py --plan-investigate <me> <plan> <sig> <absent|partial>
    commit:<landed sha> fileline:<path>:<n> -- <what the run will prove> --write
  - an LP box: --live-proof ... --write WITHOUT --tick; it appends the receipt row and prints the
    ready --plan-tick line, which goes into the evidence file
  - every box: one TICK line appended to /tmp/writers-now/<branch>-<stamp>-evidence-<target>.md
  - progress: .claude/hooks/stop/worklist.py --update <me> <item> <box sig, rc, log path>
  - never --plan-tick, never git add or commit, never an edit to a plan or any tracked file, never a
    machine on the forbidden list. A machine found busy with another run is waited for, not shared.

Each box is read clause by clause before it is called done; a bench-only proof says so. A failed run
is not retried blind: its log path, the exact command and its exit code go in the TICK line.

Report: the TICK lines (same grammar as the writers', commits=-), then the evidence file path, then
each box not run with the reason (load, a missing permit, a predecessor that failed).
  TICK <PLAN-file>.md#<sig8> <done|partial|blocked|untouched> commits=- landed=<C1|all|-> owed=<...|->
    close: worklist.py --plan-tick <me> <plan> <sig> '<live-proof line, or command rc=0 log=<path>>' --write
```

A runner holds a real lease (`worker:<agent-id>`), never `worker:queue`, since `queue-slot` trips on a `worker:queue` lease no live plan holds. When a runner reports, its next boxes are the runner's own to continue: the lead resumes it with `SendMessage` while its list has startable boxes, rather than ending the target's queue with the first report.

### 6. One thing at a time on the local machine; a refused spawn is queued

Gates, a fleet `vm:check` and an e2e run never overlap each other: writers beside gates made load 70-90 and false timeouts. Writers do not wait for a fleet run: every command a writer starts from its lease root re-execs under `systemd-run --user --scope -p CPUWeight=20` with `VITEST_MAX_WORKERS=4` (`.ci/rediacc_ci/dev/lease_weight.py`, called from `run.sh`), so the fleet run keeps its share and the writers keep landing beside it. Where `systemd-run` is missing or the cpu controller is not delegated, the writer's command runs at full weight and prints one stderr line, and that writer is held back while `uptime` reads above `nproc`. Before a wave, `uptime` is read against `nproc` for the gate run and the fleet runner's heavy half. The order on this host is writers, landing, one gate run, then the fleet runner's heavy half. Bench, hostinger and production runs work on remote machines and are exempt, except `release:local`, which builds here and counts as a gate.

A spawn refused by `block_plan_concurrency` gets its item leased to `worker:queue`, which the lease verb admits only while a live plan holds the item and stamps `HELD_BY:<plan>`, and `--update <me> <id> queued: refused by block_plan_concurrency behind <plan> (#<holding item>)` records the exact refusal. No count of writers refuses a spawn. The brief is kept verbatim in the item's text or the round log, so the retry is a copy. When an agent reports, the queue is retried in roster order before anything new starts.

### 7. Evidence, ticks and the push receipt

Only `.ci/policy/record-paths.json` paths are record-only (`agent/reviews/**`, `agent/worklist/*.jsonl`, `agent/reggate/*.jsonl`, `agent/ledgers/effort-*.jsonl`, `.ci/config/carried-reds.json`); any other commit voids the `ci:quick` receipt. A tick commit touches plan files, so ticks committed one by one void the receipt over and over. The receipt keys on `HEAD^{tree}`, not on the working tree, so uncommitted ledger rows and ticks do not disturb it until they are committed. Hence runners record and do not commit, and the lead commits every tick of the round in one batch right before the gate run. What each verb writes (read from `worklist.py` and `wl_liveproof.py`; none of them commits):

| Verb | Files written | Record-only |
|---|---|---|
| `--add`, `--add-many`, `--update`, `--lease`, `--tick`, `--defer` | the worklist event log under `agent/worklist/` | yes |
| `--plan-investigate ... --write` | `agent/ledgers/plan-investigation.jsonl` (locked append) | no |
| `--live-proof <plan> <sig> --write` | `agent/ledgers/live-proof.jsonl` (locked append, VERIFIED rows only); the full log at `.ci/cache/live-proof/<id>.log` (ignored); prints the ready `--plan-tick` line | no |
| `--live-proof ... --write --tick`, `--plan-tick ... --write` | the plan file, `.ci/config/plan-boxes.json` and `agent/INDEX.md`, each rewritten whole | no |
| `--box-progress ... --write`, `worktree land <id> --ticks --run` | `agent/ledgers/plan-box-progress.jsonl` (and the ticks, as above) | no |
| `--apply-ticks <me> --write` | per ready queued TICK row: the investigation row (when the box has none) and the tick, as above; an `applied` row in the gitignored `.claude/hooks/context/state/<me8>-pending-ticks.jsonl` | no |

The two appends take a lock, so several runners may write them at once. `--plan-tick` rewrites three whole files with no lock, so only the lead runs it, one call at a time; that is why a runner leaves `--tick` off. The tick batch reads every runner's evidence file and every writer's report, checks each TICK line against its log or landed commit, runs the `close:` lines in order, and commits in one call: `git commit -F <msg> -- agent/plans/ .ci/config/plan-boxes.json agent/INDEX.md agent/ledgers/live-proof.jsonl agent/ledgers/plan-investigation.jsonl agent/ledgers/plan-box-progress.jsonl` (only the paths this session wrote, rule 1). A runner still running at batch time keeps writing its uncommitted rows; they ride the next batch.

### 8. Land in a batch, then gate once

As each writer reports, spot-check it against the artifact (rule 4), then collect its tree: `./run.sh worktree land <id> --all --me <me>` runs the `git cherry-pick -x` picks (submodules first, with the resolvers and the migration renumbering), the generated outputs, the accept commands, the ticks and the gc, one `step <name> rc=<n>` line each, and the lead reads each step's exit code; `land <id>` alone is the dry reading, and `./run.sh worktree refresh <id>` moves a lease whose gitlink moved. The post-bash hook marks each finding a picked commit's `Fixes-Review:` trailer names `fixed <landed sha>`, printing one line per trailer (a refused mark names the manual command); then `./run.sh worktree land <id> --ticks` maps each lease commit to its landed sha and prints, per box its Plan-Box trailers name, the progress rows, a post-landing `--plan-investigate` line where the box has no row, and a ready `--plan-tick` where every clause is covered. Those lines join the tick batch of section 7 instead of running one by one. The printed lines of the round's `worktree proof cycle` join it the same way: its ready `--plan-tick` lines run in order under the lead, and its one combined commit line is the tick-batch commit, so every live box the cycle proved ticks in that one commit at the snapshot the cycle recorded. `./run.sh worktree gc --write --id <id>` frees the slot, and the slot is refilled at once from the current survey: the next link of a chain, the next unstaffed startable cluster, or a review-findings writer. A refill needs no new survey; the Stop hook's REFILL message names the unstaffed clusters whenever the roster is below 12 live writers (`CAPACITY_FLOOR`). A box ticks with the landed sha, never the lease's own. A clean pick is not re-verified: the spot-check against the artifact and the batch's single `ci:quick` judge it, and the lead re-runs a writer's accept commands only after a conflicted pick, where the hunks were matched by hand.

The SubagentStop hook queues every `present` or `done` TICK line a finished writer reports (grammar lines with nothing owed) in `.claude/hooks/context/state/<me8>-pending-ticks.jsonl`; the hook never ticks. `worklist.py --apply-ticks <me>` lists each queued row as READY, WAIT (a lease commit is not reachable from HEAD by ancestry or its `-x` line yet), CLOSED or REFUSED. With `--write` it runs `--plan-investigate ... present` where the box has no row, then `--plan-tick`, for each ready row. It retires each row that ticked and keeps each refused one with the verb's own reason, exiting 1 when any was refused. The Stop hook prints `READY TICKS: N` (check `ready-ticks`) while ready rows wait. A writer an API error killed is named at every stop with the exact `RESUME: SendMessage to=<agent id> ...` line (check `resume-dead-agent`) until the lead's transcript shows that SendMessage; a resume, never a respawn.

The order of the batch's end is fixed: last landing, the tick batch commit (with the plan, STATE and review commits), then `ci:quick` once, with `vm:check -- --commit <sha> --changed` beside it when the push range touches the VM trigger paths in `.ci/config/proof-tiers.json` (CLAUDE.md rule 1), then the push. Anything freshness-red is bumped before the batch, and `pins bump` takes `--task`.

### 9. GITHUB, TIME and OPERATOR: named once, carried by the PR

A GITHUB or TIME box is not re-surveyed every round. The first round that finds it records it once: one worklist item per box naming what settles it (the CI run on the PR head, the merge, the CD run, the window and its date). Later rounds only count it. When the PR nears merge (every CODE and LIVE box ticked or owed only to these), the boxes are carried either in the PR body's `Operational-Reason:` line, which names each signature and what settles it and admits the merge with them open, or into a post-merge plan in `agent/plans/QUEUE.md` that the next branch starts with. A CI run on the PR head settles its boxes at the next push with no extra work, and with two trees the draft PR's run on the development branch carries them; their ticks join the next tick batch.

An OPERATOR question goes in one batched `AskUserQuestion` with the recommended option first, only when no ruling settles it. There is no ask for what `feedback` memory already rules, and probing comes before calling a box operator-only (rule 3).

### 9a. The permit ask: trading risk for time (opt-in)

A round often stalls on boxes no writer or runner can move without a wider permit: a gate the recorder will not pass (no VERIFIED `vm:check`), a soak window, a production or destructive step, an external send, or a decision parked as OPERATOR. Steps 1 and 2 below run on every round, right after the survey returns, since the report (section 10) names their top reasons. Steps 3 and 4 run only when the arguments carry the word `ask` (any position; it is removed from the filter), and they run before any writer or runner of sections 3 and 5 starts, so the answers shape the round; the runs a permit unlocks then join the runners' lists.

1. **Group the stuck boxes by the reason they cannot move**, from the survey's GITHUB, TIME and OPERATOR lines and the live boxes blocked on a gate, window or permit. Skip the reasons a merge or a CI run settles, which only a box tagged `GitHub-only:` may give. Count boxes per reason and keep the top ten.
2. **Turn each reason into the permit that would move it**, phrased as the action the session would then take, with its consequence: for example a recorder waiver marked `--vm-waived ASKED:<minute>` that a later VERIFIED run confirms, a 2-hour window in place of a day, a production run on a named region, a destructive cleanup after its archive step, a real mail to a named address, or a parked decision taken now. A reason that a ruling or `feedback` memory already settles is acted on, not asked.
3. **Ask in batches of up to four** with `AskUserQuestion`, the riskier permit first and labelled with its consequence, the conservative option beside it, and a free-text answer always possible. More than four reasons go in the next batch after the first is answered.
4. **Record each answer before acting on it**: one round-log DECISIONS line with the operator's words and `ASKED:<minute>Z`, and one worklist item per permit granted naming the boxes it moves. Then the runs the permits unlock join the runners' lists.

Without the word `ask`, steps 3 and 4 do not run, and the report names the top stuck reasons in one line each, ending with "run `/writers-now ask` to be asked for the permits". With `ask` in away mode (`/awk`) the questions are refused, so step 3 parks each permit as a `[?]` whose DEFAULT is the conservative option instead of asking.

### 10. Report: numbers first

The operator reads progress, not prose. The report opens with one table, its baseline the survey of this round:

```
group           survey  ticked  landed-owed  still open
PRESENT              9       9            -           0
CODE                25      14            6           5
LIVE-BENCH          63      21            -          42
...
TOTAL              235      58            6         171
Promoted plans done: <n> of <m> (was <n0>); boxes done: <n> of <m> (was <n0>)
```

`ticked` counts boxes ticked this round (committed in a tick batch); `landed-owed` counts CODE boxes whose code landed and whose live half is owed. Then the commits landed, one line each with its sha. Then the OPERATOR items, quoted verbatim from the survey with their signatures, and the top stuck reasons of section 9a, one line each with the permit that would move it (and the answers taken, when `ask` ran). Then the staffing line, `writers: <n> started, <n> landed; runners: <n> started of <n> live targets (bench, hostinger, VM fleet, production), a target without one named with its holding rule`, so runners are counted beside writers, and the per-target staffing, one line per target: `<target>: <startable> startable, staffed by #<item> | held by #<item>: <reason> | UNSTAFFED`. An UNSTAFFED target with startable boxes means the round is not empty and did not end. Then the agents still running or queued with what holds each. No narration of the survey.
