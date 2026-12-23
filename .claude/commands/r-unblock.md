---
description: Analyze what holds the open work back and unblock it, through a self-sharpening bank of open questions. Gathers the live targets, the holds this session placed (STARVING when a hold older than an hour waits on a condition nothing moves), the held code clusters by chain root, the work staffed while its worktree is stuck in the land queue, the worktree, blocker and projection tables, and raw slices (land-queue events and landing logs, hook refusals by guard, receipt and ci:quick ages, unpushed commits, writers-now rounds against landings, every ledger's size and age, the command's own cited paths, and the change since the last run). One Fable agent answers every question of .claude/config/unblock-questions.json against those facts and proposes at most five edits to the bank or this command; the lead acts on the findings (releases holds, staffs work, queues leases), asks the operator only what is theirs, applies the edits, records each question's history and commits the bank and the command by path.
argument-hint: "[optional plan, target or topic filter, e.g. 'bench' or 'run-animations']"
allowed-tools: Bash(python3 scripts/dev/unblock_facts.py:*), Bash(.claude/hooks/stop/worklist.py --list --open:*), Bash(.claude/hooks/stop/worklist.py --add:*), Bash(.claude/hooks/stop/worklist.py --add-many:*), Bash(.claude/hooks/stop/worklist.py --tick:*), Bash(.claude/hooks/stop/worklist.py --update:*), Bash(.claude/hooks/stop/worklist.py --lease:*), Bash(.claude/hooks/stop/worklist.py --defer:*), Bash(.claude/hooks/stop/worklist.py --writers-now-start:*), Bash(python3 .claude/hooks/stop/wl_away.py status:*), Bash(./run.sh worktree lease), Bash(./run.sh worktree leases), Bash(./run.sh worktree land --queue:*), Bash(./run.sh worktree land:*), Bash(./run.sh worktree refresh:*), Bash(./run.sh worktree proof cycle:*), Bash(git log:*), Bash(git diff:*), Bash(git add:*), Bash(git commit:*), Bash(date:*), Agent, AskUserQuestion
---

## Facts, gathered

!`python3 scripts/dev/unblock_facts.py --me "${CLAUDE_CODE_SESSION_ID:0:8}"`

## Why this command exists

On the night of 2026-12-07 about 313 startable live boxes on bench, hostinger and the VM fleet sat frozen behind three holds this session placed that nothing worked on, production's 40 sat held by default with no hold item behind them, 191 of 196 code clusters were held behind box chains rooted in those live boxes, and the few startable clusters counted as staffed because an item pointed at a worktree stuck in the land queue.
Every check was satisfied while plan progress barely moved (2342 to 2345 of 3298 boxes). The operator's ruling of 2026-12-08T05:52Z allows every live target (bench, hostinger, the VM fleet, production); there are no real customers yet.

Fixed tables answer only the questions their author thought of. Since the operator ruling of 2026-12-09T15:17Z the command asks a bank of open questions instead (`.claude/config/unblock-questions.json`): each run answers every question against raw facts, scores each answer, and sharpens the bank, so a question that surfaces findings stays, a vague one gets sharper, a question that finds nothing for ten runs retires with a reason, and a question no source can answer gets its source.

## How the machine and the pipeline work

This is the standing setup (operator rulings of 2026-12-09, agent/plans/PLAN-local-load-github-feed.md). Step 0 checks each line against the host and the tree, and whatever does not hold yet is the open box of that plan named in brackets.

- **Cores.** The host is an i9-12900: performance threads 0-15 (`/sys/devices/cpu_core/cpus`) and efficient cores 16-23 (`/sys/devices/cpu_atom/cpus`). Claude panes and everything they start run on 16-23 (`.ci/rediacc_ci/dev/pane_scope.py`, LG4). Heavy work (gates, tests, builds, landing checks, proof builds) runs through `.ci/rediacc_ci/dev/lease_weight.py --heavy` (LG2): check runs (`ci:quick`, land batches, proof runs) in `rediacc-gate.slice` on 0-15, ahead of everything else, all other runs in `rediacc-heavy.slice` on 4-15 (*Checks go first* in docs/workstation-resources.md), and the KVM guests in `machine.slice` on 0-15. The user manager delegates `cpuset` (LG3, the operator's root drop-in, documented in docs/workstation-resources.md).
- **Memory.** Every heavy command runs in a capped `run-*.scope` (`MemoryMax` 40%, a scope-own oomd kill at 50% pressure for 30 s, no `MemoryHigh`); `block_uncapped_heavy_run` refuses a bare one. The oomd victim under pressure is the capped run, never the desktop.
- **Live proof order.** Bench boxes that only call the bench account server `bench-eu.rediacc.cloud` run whenever ready and count when they pass. Boxes that need a machine prove on the local `./rdc.sh --config dev ops` VMs first (ledger target `vm`), where the AI fails, fixes and reruns freely. Hostinger runs only boxes that truly need the real server, and only after the same check passed on a VM (LG6). The full local `vm:check` gates only the ready flip of the draft PR.
- **VM legs.** `vm_legs` in agent/plans/QUEUE.md `## Settings` is `github`: green GitHub e2e jobs for the same head stand in for the long local VM legs, and each skipped leg prints its local reproduction command, which runs cold (LG5). The ready flip falls back to the local leg by name when the mapped GitHub job did not run.
- **GitHub feed.** The development branch pushes to its draft PR at the cadence CLAUDE.md sets (`pr.push-cadence`), on a ci:quick receipt; the clock and network gates that stopped every preflight in December (pin freshness on upstream 502s, review resolutions, budget freshness under load) fail only on a real defect (LG10); the gates that read live PR bodies are gone (LG1). `promote_draft` stays off. The landing tree works main's release while the development tree builds.
- **Landing.** The land queue lands in batches; a held lease that changes a failing gate's own inputs is tried as that gate's repair; a lease a running batch lists counts as moving. When a repair still sits behind the area it repairs, it lands directly (`./run.sh worktree land <id> --all --me <me>`).
- **Proof tree.** Nothing runs in /home/developer/console-proof between cycles; a cycle stops its dev stack on every exit path.

## What the facts hold

The tables come first (live targets, holds, staffed but stuck, expired land leases, chain roots, staff rows, proof cycle timings, worktrees, projection, tasks in flight), then the raw slices, each under its own heading `## Slice <name>`. A slice runs under its own time limit so the whole gather stays under the 120 s expansion limit; one that hits its limit prints the rows it had and a `CUT:` line naming the cut, and one that fails prints an `ERROR:` line. A cut or failed slice is a fact too: a question that needed it scores "could not answer" and names the cut.

- `land-queue-events`: event counts per kind of `.git/rediacc-land-queue.jsonl` over 24 h, 7 d and all time, and its raw tail.
- `landing-logs`: the batch, landed, deferred, unjudged, red, red-delta and apply-ticks lines of the newest `.git/rediacc-land-queue/<n>.log` files.
- `hook-refusals`: refusals per guard and chain from the hook chain ledger `.ci/cache/hook-ledger/chains*.jsonl` (written by `.claude/rediacc_hooks/dispatch.py`), with guards cut off at their budget and guards that crashed.
- `receipts` and `ci-quick-runs`: each tree's push receipt age, head, exit and failed count, and the newest ci:quick event streams with their run-end outcome.
- `unpushed`: commits ahead of and behind the local `origin/<branch>` ref per repository, and that ref's age.
- `rounds-vs-landings`: writers-now rounds per UTC day beside the land queue's enqueues, batches, landings and deferrals.
- `ledgers`: size, line count and last-write age of every file under `agent/ledgers/`.
- `command-text`: this file's last commit age and every repo path it cites that does not exist.
- `question-bank`: every active question with its sources and history (asked, findings, runs since a finding), the retired ones with their reasons, and any guard the bank breaks.
- `change`: every slice number now beside the last marked run's, and the top fix that run named.

The blind-spot history table lists the entries of `agent/ledgers/unblock-blindspots.jsonl` still open from before the bank. New blind spots are no longer recorded there: a gap becomes a "could not answer" and a source edit. An old entry a slice or a landed fix now covers is closed with `python3 scripts/dev/unblock_facts.py --mark-fixed '<seen prefix>' <sha>`.

## What to do

Filter: `$ARGUMENTS`. When non-empty, keep only rows whose target, plan, box, cluster, worktree or blocker matches it, and say how many rows each table hid. The question pass always sees every slice.

### 0. Check the setup, then make it true

Before anything else, check each line of *How the machine and the pipeline work* and act on the gap in this turn:

1. `cat /sys/fs/cgroup/user.slice/user-1000.slice/user@1000.service/cgroup.controllers` lists `cpuset`. When it does not, the operator's root step (LG3) is still open: print its exact commands from docs/workstation-resources.md once, with the note that `/r-pause` comes first because the restart closes every pane, and carry on. When it does, `grep Cpus_allowed_list /proc/self/status` from a pane reads `16-23`; otherwise run `python3 .ci/rediacc_ci/dev/pane_scope.py --all`.
2. `grep -n vm_legs agent/plans/QUEUE.md` shows the setting; a missing one means LG5 or LG5s is open.
3. The `unpushed` slice names the age of the pushed tip. Older than 2 hours with a ci:quick receipt for the tree (the `receipts` slice) means the push is owed now, through the push guards; with no receipt, the receipt run is the top blocker of step 2 and its red gates are named.
4. `./run.sh worktree land --queue --status` and the "Staffed but stuck" table: a repair deferred behind its own area lands directly; a batch that deferred most leases behind one area means that area's repair goes first.
5. `pgrep -af /home/developer/console-proof/` lists nothing older than an hour between cycles; anything that old is an orphan and is stopped before the next cycle.
6. `python3 .claude/hooks/stop/worklist.py --plan-boxes agent/plans/PLAN-local-load-github-feed.md`: every open box has a writer, a runner, a landing queue entry, or a hold with a moving clause; an unstaffed one is staffed in this turn.

### 1. Answer every question in the bank

Spawn ONE read-only Agent: `subagent_type: "Plan"`, `model: "fable"` (when the Agent tool offers no `fable` model, use `opus` and say so in the report). Its brief carries:

- the whole *Facts, gathered* output above, verbatim, tables and slices alike;
- the path of the bank, `.claude/config/unblock-questions.json`, and of this command, `.claude/commands/r-unblock.md`, both to read whole;
- the ask, in two parts.

First, answer EVERY active question of the bank against the facts, each scored one of three ways: `finding` (what it is, with the file or slice and the number that shows it), `nothing` (the sources were read and hold nothing for it), or `unanswerable` (naming the missing source, or the slice that was cut). A guess is `unanswerable`, never a finding.

Second, propose at most five edits, each with the evidence behind it, of these kinds only:

- `add`: a new question that would have surfaced one of this run's findings sooner, with its group and sources;
- `sharpen`: a vague question rewritten so its answer is a number or a named item;
- `retire`: a question with no finding in its last 10 runs (`Runs since a finding` of at least 10 in the `question-bank` slice), with a written reason;
- `source`: a new slice for a question scored `unanswerable`, naming the file or command it reads;
- `command`: a line of this file whose text was wrong or stale, with the exact replacement.

The reply is one JSON object, `{"answers": {"<id>": {"verdict": "finding|nothing|unanswerable", "evidence": "<file or slice: number>"}}, "edits": [{"kind": "...", "id": "<question id or none>", "change": "...", "evidence": "..."}]}`, followed by the findings in plain words ranked by the boxes or hours each one costs. The agent edits nothing.

### 2. Name the top blockers

In plain words, list the five blockers that free the most boxes, from the tables and the findings: a held or unstaffed live target counts its startable boxes; a chain root counts its "Boxes held"; a STARVING or RELEASABLE hold counts what its target or cluster holds; a deferred lease counts the items and boxes in "Staffed but stuck"; a finding counts what it names. One line each: what it is, how many boxes or hours it frees, and who can clear it (this session, or the operator).

### 3. Ask the operator only what is theirs

A decision is the operator's only when the answer changes what happens next and the code, the rulings or a sensible default cannot settle it: product intent, risk acceptance, spending, anything outward-facing or irreversible. A question the session can answer by running something is a task, not a question. Before asking, grep the plans and `git log --grep` for an earlier `ASKED:` ruling on the same point.

- When the away line above says off, ask with `AskUserQuestion` under the rules of `.claude/commands/r-ask.md`: one or two plain sentences of background before each question, the recommended option first and labelled `(Recommended)`, each option naming its consequence, the rejected alternative on the ballot, at most four per call.
- When the away line says ON, ask nothing: park each decision with `worklist.py --defer <me> <id> '<question> DEFAULT: <action>'` (an `--add` first when no item tracks it), and carry on with the default.
- When nothing survives the filter, say so in one line. That is the common case.

### 4. Act on everything the session can decide

Do these in this turn, in one message where they are independent:

- **Ticking the holds**: `python3 scripts/dev/unblock_facts.py --me <me> --holds-json` prints every hold row (the full item id, its flag, condition, target and age, EXPIRED included) as JSON; tick from its ids instead of the table's short ones.
- **Staffing briefs**: each brief's `Plan-Box:` line is copied verbatim from `python3 .claude/hooks/stop/worklist.py --plan-boxes <plan>`, the bare `PLAN-x.md#<sig8> clauses=...` form with no `agent/plans/` prefix; a spawn with the prefixed form is refused with "Missing Plan-Box".

- **STARVING holds of this session**: release each one. Tick the hold item with the evidence `released: <its condition> was not moving (<why column>); /r-unblock <UTC minute>`, then staff what it held (next bullets). A hold whose reason still stands gets a fresh `until:` clause that names something moving (a queued lease, an item with a live worker) instead of the stale one.
- **RELEASABLE holds**: tick each with the evidence `until <condition>, hold released`.
- **EXPIRED holds**: tick each with `expired: prose hold past its window, holds nothing (flagged at scripts/dev/unblock_facts.py:607) nocommit:no-tracked-change`, citing the line that flags a hold EXPIRED (re-read with `grep -n '"EXPIRED"' scripts/dev/unblock_facts.py` when the file moves); `--tick` requires a file:line and the `nocommit:` reason. A hold whose lease still holds unlanded commits refuses the tick; it is re-leased to that lease's landing (`--lease <me> <id> +120 worker:land:<lease>`) instead. They clutter the store and the next reader.
- **Held or unstaffed live targets**: every target is allowed, production included (ruling ASKED:2026-12-08T05:52Z), so production is never treated as held by default: an unstaffed production row is staffed like any other. Start the runners for each one with startable boxes: bench, hostinger and the VM fleet through one `./run.sh worktree proof cycle --me <me> --targets <list>` run from the proof tree, production through a `runner:prod` item with its own runner, following `.claude/commands/r-writers.md` step 5, with production through `/r-drill`. Record a `runner:<target>` item per target and lease it to the real worker id.
- **Staffed but stuck**: for each deferred lease, read its blocker. A check area whose repair is already queued takes `./run.sh worktree land --queue <lease> --me <me> --repair <area>`; a lease waiting on another lease waits only while that lease has no landed event newer than the deferral, and is otherwise queued again now; a floor red is queued again once its failing tests are shown to fail on the landing tip as well; a hand conflict takes `./run.sh worktree refresh <lease> --resolve` in a lease writer; a do-not-land hold is re-read against its reason and, when that reason no longer holds, the hold item is ticked and the lease re-queued.
- **Chain roots the session can clear**: a root of class "startable code box" gets a writer now (`worklist.py --writers-now-survey` or a lease writer with the cluster's Owns); a "lead box" root is the lead's own step and is done in this turn when it takes minutes; a "landing" root is landed with `./run.sh worktree land <id> --all --me <me>` once its spot-check passes; a "live target" root rides the runner started above.
- **Findings**: a finding the session can fix in minutes is fixed inline and committed by path; a bigger one gets a lease writer (sonnet, its files as `Owns:`, a control that fails without the fix as the accept command, the lease rules: commit only through `./run.sh worktree commit --msg - -- <paths>`, never push, branch, cherry-pick or touch `agent/**`, then `./run.sh worktree land --queue <lease-id> --me <me>`), tracked with `worklist.py --add` and `--lease` to the real agent id. The finding that frees the most is this run's top fix.

### 5. Sharpen the bank

Apply the agent's edits in this run, at most five, each by a targeted edit:

- `add`: a new entry in `questions` with the next unused id (`q<n>`, never reusing a retired id), `added` set to today's UTC date and a zeroed `history`.
- `sharpen`: the question's `text`, `group` or `sources` changed in place; its id and history stay.
- `retire`: the entry moved from `questions` to `retired` with its history, a `retired` date and a written `reason`.
- `source`: a lease writer adds the slice to `scripts/dev/unblock_facts.py` with a fixture test in `.ci/rediacc_ci/tests/test_dev_unblock_facts.py`, red first, its time limit inside the 120 s budget; the question names the source once the slice lands.
- `command`: the line of this file replaced as proposed, in present tense.

The guards, which `--check-bank` enforces on the bank and the lead keeps for this file: the bank never drops below 20 active questions; a retirement carries a written reason and comes only after 10 runs without a finding; no question leaves the bank except by retirement; at most five edits per run, the bank's and this file's together.

Then record every answer and check the guards, reading the verdicts from the agent's JSON:

```
printf '%s' '{"q1": "finding", "q2": "nothing", "...": "unanswerable"}' | python3 scripts/dev/unblock_facts.py --record-answers -
```

It refuses a run that leaves an active question unanswered or names an unknown verdict, advances each question's `history` (`asked`, `findings`, `since_finding`, `last_asked`), and exits 1 on any broken guard against the bank committed at HEAD. Print `git diff -- .claude/config/unblock-questions.json .claude/commands/r-unblock.md` for the report, then commit both by path with a `PR-TASK:` trailer and the `--record-answers` exit code in the body:

```
git commit -F - -- .claude/config/unblock-questions.json .claude/commands/r-unblock.md
```

### 6. Mark the run

After steps 4 and 5 have acted, mark the run with its top fix, so the Stop hook's `starving-hold` check stands down for 20 minutes while the released holds and started runners take effect, and the next run's `change` slice measures what the fix moved:

```
python3 scripts/dev/unblock_facts.py --mark-run --me "${CLAUDE_CODE_SESSION_ID:0:8}" --top-fix '<the top fix, with its item id or sha>'
```

It appends `{"at", "me", "numbers", "top_fix"}` to `agent/ledgers/unblock-runs.jsonl`: `numbers` are the slice numbers at marking time. Mark the run only when step 4 ran and step 5 recorded: `--record-answers` exits 0, the question-bank slice shows an Asked of at least 1 for every question, and `--top-fix` is never empty. A run that stopped before acting or recording leaves the check armed.

### 7. Report in one screen

The top blockers with the boxes each frees; every question's verdict in one table (id, verdict, evidence), findings first; what this run released, started, fixed and re-queued (item ids and worker ids); the questions asked or parked with their DEFAULT; the edits applied with the bank and command diff; the commit sha; and the model the question pass ran on. Keep the gatherer's tables as printed when quoting them; do not recompute numbers.
