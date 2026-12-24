---
description: Run one round over the Promoted plans, from the survey to writers, live runs, landings, ticks and the report.
argument-hint: "[ask] [plan names or parts of them, e.g. 'backup proxy'; empty = every unfinished Promoted plan; 'ask' = ask for the permits that would move stuck boxes]"
allowed-tools: Bash(.claude/hooks/stop/worklist.py --list --open:*), Bash(.claude/hooks/stop/worklist.py --writers-now-survey:*), Bash(.claude/hooks/stop/worklist.py --survey-judge:*), Bash(.claude/hooks/stop/worklist.py --writers-now-start:*), Bash(.claude/hooks/stop/worklist.py --migrate * --all --plans), Bash(.claude/hooks/stop/worklist.py --migrate * --candidates), Bash(.claude/hooks/stop/worklist.py --plan-investigate:*), Bash(.claude/hooks/stop/worklist.py --plan-tick:*), Bash(.claude/hooks/stop/worklist.py --arm-from-survey:*), Bash(.claude/hooks/stop/worklist.py --armed-list:*), Bash(.claude/hooks/stop/worklist.py --live-proof:*), Bash(.claude/hooks/stop/worklist.py --box-audit:*), Bash(.claude/hooks/stop/worklist.py --add:*), Bash(.claude/hooks/stop/worklist.py --add-many:*), Bash(.claude/hooks/stop/worklist.py --lease:*), Bash(.claude/hooks/stop/worklist.py --update:*), Bash(.claude/hooks/stop/worklist.py --review-mark:*), Bash(git add:*), Bash(git commit:*), Bash(npm run login\:bench:*), Bash(python3 scripts/dev/full_check.py:*), Bash(python3 scripts/dev/red_jobs.py:*), Bash(.ci/scripts/ci/ci-trace.py:*), Bash(git branch:*), Bash(git log:*), Bash(ls:*), Bash(sed:*), Bash(grep:*), Bash(date:*), Bash(uptime:*), Bash(nproc:*), Bash(python3 -c:*)
---

## Facts

- Branch: !`git branch --show-current`
- UTC now: !`date -u +%Y-%m-%dT%H:%MZ`
- Effort: !`sed -n '/^## Settings/,/^## /p' agent/plans/QUEUE.md | grep -E '^effort:' || echo '(no Settings section)'`
- Promoted plans: !`sed -n '/queue:progress:begin/,/queue:progress:end/p' agent/plans/QUEUE.md | grep '^- ' || echo '(no progress lines)'`
- Plans with an open box: !`sed -n '/queue:progress:begin/,/queue:progress:end/p' agent/plans/QUEUE.md | grep -cE '[|] [0-9]+ open [|]' || true`
- Leased items, all sessions: !`.claude/hooks/stop/worklist.py --list --open 2>/dev/null | grep -cE '^[[:space:]]*- \[>\]' || true`
- Last survey: !`ls -t /tmp/writers-now/*.md 2>/dev/null | grep -v -e '-evidence-' -e '-seeds\.md$' -e '-ready\.md$' | head -1 | grep . || echo '(none)'`
- Filter: `$ARGUMENTS`

## What to do

One round moves the Promoted plans forward in the development tree (the main checkout), which never waits on the landing tree. It is measured by boxes ticked and commits landed. `worklist.py` below is `.claude/hooks/stop/worklist.py`, and `<me>` is the first eight characters of the session id. A file named in a step is read at that step, not earlier.

### 0a. Own every idle session's work

`worklist.py --migrate <me> --all --plans` moves the open items and plans of every session that is not live here. Running it is the consent, so nothing is asked. Each printed `HANDED OFF NEXT ACTION` is added with `--add` before step 0, which makes it a seed of the round. After an adopted plan, run `npm run check:ci-plan-record -- --update`. The moved store and plan files are committed by name in the tick batch (step 8).

### 0. Compile the survey

`worklist.py --writers-now-survey <me> <survey path> [plan words]`, with the path `/tmp/writers-now/<branch>-<UTC stamp>.md`.

No agent reads the queue. The verb classes every open box, records the round and writes beside the survey:

- `<branch>-<UTC stamp>-seeds.md`: what this session's reports, items and reviews surfaced since its last round, classed in the survey's `## Seeds`;
- `<branch>-<UTC stamp>-ready.md`: the mechanical ready verdict of `wl_boxready.ready_boxes`;
- `<branch>-<UTC stamp>-armed/`: one brief draft per held cluster;
- `<branch>-<UTC stamp>-unsure.jsonl`: the boxes no rule decides.

A round the verb records as a **skip round** ends here with one report line. Its printed counts are the baseline of step 10. How rounds, seeds and judgments are counted is in `docs/agent-reference/plan-records.md` (*Round cadence and seeds*), read only when the verb's answer looks wrong. A wrong class is a defect of the rule named in the row's evidence cell (`wl_survey.py`) and is fixed there.

### 1. Judge the UNSURE rows, then read the classes

UNSURE rows are the only boxes a model reads. A handful is judged inline. More go to one read-only `general-purpose` agent on the strongest model offered, with the judge's brief of `docs/agent-reference/writer-brief.md`. The answers are recorded with `worklist.py --survey-judge <me> <unsure file> --from <answers.jsonl>`.

**Judge before the final write**: the command of step 0 then runs again with the same path, and that survey is the one staffed from. The clusters a rule already classed may start while the judge works.

| Class in the survey | What the lead does |
|---|---|
| `CODE (CODE-START)` | a writer in a lease (step 3) |
| `CODE (HELD)` | nothing by hand: armed behind its blocker (step 2) |
| `CODE (CODE-LEAD)` | the lead's own edit, with no lease |
| `PRESENT` | check the evidence and tick (step 2) |
| `PRESENT (IN-LEASE)` | land that lease (step 7) |
| `PRESENT (LANDED-UNTICKED ...)` | `local`: run its accept and tick; `live`: joins its target's list |
| `PRESENT (CLOSED-BY-RULING)` | close it with the ruling; its lease is not landed |
| `LIVE-BENCH`, `LIVE-VM`, `LIVE-HOSTINGER`, `VMCHECK-SUITE` | the proof cycle (step 5); a VERIFIED `vm:check` receipt settles the last |
| `LIVE-PROD`, `HAND-DRILL (on <target>)` | a runner through `/r-drill` (step 5) |
| `GITHUB`, `TIME`, `OPERATOR` | named once (step 9) |

A `[writer]` box waits only for what its own `Depends on:` names, or for the writer work of its plan's prerequisite. A prerequisite with only live, lead, operator, GITHUB or TIME boxes left has landed its code and satisfies `Depends-On:` for downstream `[writer]` boxes, while downstream live boxes still wait. A shared file, a migration number or an owed tick holds nothing. An unfinished prerequisite that holds proven work is staffed in this wave, never parked behind a waiver (ASKED:2026-12-22T04:37Z). A writer's or runner's report overrides the survey.

### 2. The lead's own batch, before any new writer

1. **Pipeline first.** `PYTHONPATH=.ci python3 -m rediacc_ci.dev.land_backlog` answers REPAIR, DRAIN, BUILD or UNKNOWN. Under REPAIR or DRAIN no new code lease starts: only repairs, writers inside an existing lease and live runs do, while the queue is landed and the set-aside leases are rechecked. Under every answer, finished work lands before new work is written: a written step that is not landed holds everything behind it and grows more conflicts each day (measured: the largest quick gain was work already written).
2. **A gate red on the tip** (`./run.sh worktree land --queue --status`) is repaired in the main checkout and committed by path with that gate at rc=0, never through a lease (ASKED:2026-12-19T06:07Z).
3. **PRESENT boxes.** Check the cited evidence against the tree, then `worklist.py --plan-investigate <me> <plan> <sig> present <kind>:<token> -- <evidence> --write` and `--plan-tick <me> <plan> <sig> '<evidence>' --write`. A box whose evidence does not hold goes back to its real class.
4. **Unlock steps** of the survey's *Lead steps that come first*, since startable clusters name them.
5. **Arm** the `## Armed` rows: `worklist.py --arm-from-survey <me> <survey path>`. The briefs under `agent/<me>/armed/` join the tick batch.
6. **Bench corrections**: the box line stays byte-identical, with `(corrected ASKED:<minute>Z) <bench form>` on an indented line under it. A clause bench cannot prove is named in its own box, never dropped.

### 3. Writers

Read `docs/agent-reference/writer-brief.md` now: the brief, the lease rules and the report grammar.

- **One writer per startable cluster, all in one message** with the live runs of step 5. Order: live runs, review writers (step 4), then code. Clusters that share a file go to one writer or a chain.
- **No count limits a wave; free memory does**: about 3 GB per writer with 6 GB to spare (`docs/workstation-resources.md` section 9). While startable clusters remain, the hook orders a refill below 12 live writers.
- **Route**: `isolation: "worktree"` on the Agent call cuts the lease. A writer inside an existing lease (`Works-In-Lease:`) is started without it.
- **Model**: `sonnet` where the oracle exists, `opus` where the box creates it (a gate, a guard, a schema).
- **Signatures** come from the `worklist.py` listing with their labels, never from `open_sigs` in `plan-boxes.json`, which is sorted and pairs them wrongly.
- **Track** the wave with one `worklist.py --add-many <me>` call, one line per agent with its plan or target and its box signatures. Lease each to the real agent id once the Agent call returns it (`--lease <me> <id> +120 worker:<agent-id>`), and `--plan-investigate` each CODE box.
- **A free slot is refilled at once** from the same survey. Follow-ups, review findings and deferred landings go back to the lease's author by `SendMessage`.

### 4. The review writer and the speed-up writer

**Open review findings** of this branch (`agent/reviews/<branch>/`) are grouped by file, one standing writer per group and at most four, with `Plan: none -- review findings of landed commits` and the finding ids and texts. A finding of a commit landed during the round goes to its group's writer at once. The landing marks what a `Fixes-Review:` trailer names; a finding that is no defect is closed by the lead with `--review-mark <me> <id> not-a-bug <evidence>`.

**The worst bottleneck** gets one writer in the same wave unless one is live: the shared dependency (`ci:quick`, `vm:check`, a flaky guard) with the highest runs times wall time since the last round, read from the run logs. Its brief carries the measured cost and an accept with a control that fails without the change.

### 5. Live runs, in the same wave

Every target with startable boxes is covered in every round.

- **The proof cycle** takes the LIVE boxes: `./run.sh worktree proof cycle --me <me> --targets vm,bench,hostinger`, typed once per round in the main checkout. It prints the tick lines and commits nothing.
- **`/r-drill`** takes what the cycle cannot reach: the HAND-DRILL boxes of every target, and production. Its facts print the limits per target, and `docs/agent-reference/live-runs.md` holds the runner brief, the evidence and the tick rules. An idle lead starts these rather than stopping (ASKED:2026-12-17T13:26Z).

A box starts by its `Needs:` value: `none` at once, `bench-deploy` after the cycle's deploy, `verified-vmcheck` after a VERIFIED receipt, `pushed-head` after the push of step 8.

### An empty round

A round is empty only when every startable cluster has a writer and every target with startable boxes has a runner or a live hold. The survey's `## Staffing` table shows which. With no cluster to start, the lead works `## Small pieces` from the top and starts the first `## Proof leverage` rows.

The tokens go in the item's `--add` text, since a later note overwrites the others. `<target>` is `bench`, `hostinger`, `vm` or `prod`.

| Token | Effect |
|---|---|
| `runner:<target>` | staffed while its worker is live or the item moved in the last 45 minutes |
| `runner-hold:<target> until:<clause>[,<clause>] -- <reason>` | held until every clause resolves, at most 24 h |
| `runner-hold:<target> -- <reason>` | held for 120 minutes after the last `--update` |

A clause is `lease:<id>`, `commit:<sha>`, `item:<id>` or `box:<plan>#<sig8>`. A hold is a reason that is still true, never a way to park a target, and a running land is none.

### 6. One heavy run at a time

A full check run, a fleet `vm:check`, an end-to-end suite and `release:local` never overlap on this machine. Writers may work beside a fleet run, since a lease command runs at low CPU weight. The order is writers, landings, the gate run, then the heavy part of the VM list. Remote targets never wait.

A spawn refused by `block_plan_concurrency` is queued: its item is leased to `worker:queue`, `--update` records the refusal and the holding item, and the brief is kept word for word. The queue is retried in order when an agent reports, before anything new starts. A live runner holds its real id, never `worker:queue`.

### 7. Land each report

1. Spot-check the report against the files (CLAUDE.md rule 3). Each `FOLLOW-UP` line is staffed into the same lease before it lands, never after.
2. `./run.sh worktree land <id> --all --me <me>` picks, regenerates, runs the accepts, ticks and collects the tree. Read the rc of every `step` line. Several leases go through `land --queue <id>... --me <me>`, `--keep` keeps the tree for the next link of a chain, `land <id>` alone is the dry reading, and `./run.sh worktree refresh <id>` moves a lease whose gitlink moved.
3. A clean pick is not verified again. After a conflicted one the file is re-read whole and the accepts run again.
4. A box ticks with the landed sha, never the lease's own, and only after the lead has run one of its accept commands (measured: about a quarter of the "done" answers of agents did not hold). `worklist.py --apply-ticks <me>` lists the ticks finished writers reported, and `--write` applies the ready ones.

A writer killed by an API error is resumed with the `RESUME:` line the hook prints, never spawned again.

**Large leases and side sessions** land in one order, fixed early and written down with the shas, and with who must deploy or land what first. The rules:

- The next lease is brought onto the tip while the full check of the one before it runs, so its conflicts are solved in time that is otherwise a wait. A generated file is never merged by hand: it is generated once after the last pick.
- Nothing is committed or picked in a tree whose landing runs. The commits wait in a list.
- A side session refreshes once, onto ONE named sha, when its turn comes, not after each landing before it.
- A change that can lose data, open access or charge a customer gets a fresh reader before it lands, and again after its fixes: an agent that has not seen the work, is given the diff and not the conclusion, and is asked for the worst case. The lead checks the worst claims in the code (measured: such readers found real data loss that every test had passed).

### 8. Tick once, gate once, push

The order is fixed, because a tick touches plan files and voids the `ci:quick` receipt:

1. The last landing, and any freshness bump (`npm run pins -- bump <id>`).
2. The tick batch: every writer's report and every evidence file, each line checked against its commit or log, one `--plan-tick` at a time. One commit by path takes the ticks (paths in `live-runs.md`, *Ticks*) with the survey's ledger rows, plan, review and STATE changes of this session.
3. One full check for the whole batch: `python3 scripts/dev/full_check.py run --log <file>` in the background. It asks what is cheap first (uncommitted code, missing reviews, red GitHub jobs without a mark, findings from outside, the tests of the changed files, each changed test file alone) and starts `npm run ci:quick` only when nothing stops it (measured: an error found in minutes instead of at the end of the run). No other test run on this machine goes beside it but one: `npm run vm:check -- --commit <sha> --changed`, when the push range touches the VM trigger paths.
4. The push of exactly the tested commit. Commits made during the run wait for the next one.
5. GitHub, at the first red and not at the next push: `.ci/scripts/ci/ci-trace.py --wait` as a background call ends at the first failed job, then `python3 scripts/dev/red_jobs.py collect <run>` records every red one. Each gets its cause and a mark (`fixed`, `outside`, `open`), and a job that cannot run on this machine says why. The label `no-auto-cancel` on the draft PR lets every job report, so one run shows all errors. A job red on GitHub and green here points at something only this machine has: a folder, an identity, a tool, a private checkout.

While the full check runs, the lead prepares the next landing, reads reports and answers questions. A red it prints on the way is fixed at once, not at its end. A red that GitHub sees too is repaired, never added to `carried-reds.json`.

The reviews of a landed batch and its structural proofs start with the last pick, not with the full check. Beside them runs one early `npm run ci:quick -- --stop-on-cheap-red`: its short checks show the small reds within minutes (measured), the authors fix theirs while the reviews go on, and the one full check starts from a clean state. A blocking review finding goes to the author of the lease in one message, with the question whether it is a defect or intended. An accept command is taken from `package.json` or the plan, never typed from memory: a script name that no longer exists proves nothing.

A read-only `sonnet` agent reads that one gate run: per red it names the commit, its lease (from the `-x` line) and the author, and resumes the author with the gate's output. A red with no author left goes to the review writer. It starts no second run.

### 9. What only GitHub, time or the operator settles

A GITHUB or TIME box gets one worklist item naming the run, merge or date that settles it, and later rounds only count it. Near the merge these boxes ride the `operational-reason` label, with a row in `agent/ledgers/operational-reasons.jsonl` per signature, or a post-merge plan in `QUEUE.md`.

OPERATOR questions are asked early in the round, few and in plain words with an example, in one batched `AskUserQuestion`, the recommended option first, and only when no ruling settles them and a probe showed the session cannot.

**Permits.** Right after the survey, group the boxes stuck on a gate, a window or a permit by reason, leaving out what a merge or a CI run settles, and turn the top ten into the permit that would move each, with its consequence. The report names them. With `ask` in the arguments (never a plan word) they are asked before any writer or runner starts: up to four per question batch, the riskier permit first and labelled, the conservative one beside it. Each answer is recorded with its `ASKED:<minute>Z` and one item naming the boxes it moves, before anything acts on it. With the operator away, each becomes a `[?]` whose DEFAULT is the conservative option.

### 10. Report, numbers first

```
group        survey  ticked  landed-owed  still open
PRESENT           9       9            -           0
CODE             25      14            6           5
...
TOTAL           235      58            6         171
Promoted plans done: <n> of <m> (was <n0>); boxes done: <n> of <m> (was <n0>)
```

`landed-owed` counts CODE boxes whose code landed and whose live half is owed. Then, one line each: the commits landed with their shas; the OPERATOR items word for word with their signatures; the top stuck reasons with the permit that would move each, ending with "run `/r-writers ask`" when it was not given; the writers started and landed; per target its startable count and `staffed by #<item>`, `held by #<item>: <reason>` or `UNSTAFFED`; the agents still running or queued and what holds each. An `UNSTAFFED` target means the round has not ended.
