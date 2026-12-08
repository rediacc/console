---
description: Analyze what holds the open work back and unblock it. Gathers the live targets with their startable boxes, the holds this session placed (STARVING when a hold older than an hour waits on a condition nothing moves), the held code clusters grouped by the root box of their chain, the work counted as staffed while its worktree is stuck in the land queue, and the worktree, blocker and projection tables. Then names the top blockers by boxes unblocked, asks the operator only what is genuinely theirs, acts on everything else (releases its own starving holds, staffs live targets and startable clusters, re-queues stuck worktrees), consults Fable each run on the top three changes that cut proof-cycle wall time and staffs the first, and improves itself on every call by recording each blind spot it met and covering the open ones in the gatherer.
argument-hint: "[optional plan, target or topic filter, e.g. 'bench' or 'run-animations']"
allowed-tools: Bash(python3 scripts/dev/unblock_facts.py:*), Bash(.claude/hooks/stop/worklist.py --list --open:*), Bash(.claude/hooks/stop/worklist.py --add:*), Bash(.claude/hooks/stop/worklist.py --add-many:*), Bash(.claude/hooks/stop/worklist.py --tick:*), Bash(.claude/hooks/stop/worklist.py --update:*), Bash(.claude/hooks/stop/worklist.py --lease:*), Bash(.claude/hooks/stop/worklist.py --defer:*), Bash(.claude/hooks/stop/worklist.py --writers-now-start:*), Bash(python3 .claude/hooks/stop/wl_away.py status:*), Bash(./run.sh worktree lease), Bash(./run.sh worktree leases), Bash(./run.sh worktree land --queue:*), Bash(./run.sh worktree land:*), Bash(./run.sh worktree refresh:*), Bash(./run.sh worktree proof cycle:*), Bash(git log:*), Bash(git add:*), Bash(git commit:*), Bash(date:*), Agent, AskUserQuestion
---

## Facts, gathered

!`python3 scripts/dev/unblock_facts.py --me "${CLAUDE_CODE_SESSION_ID:0:8}"`

## Why this command exists

On the night of 2026-12-07 about 313 startable live boxes on bench, hostinger and the VM fleet sat frozen behind three holds this session placed ("wait for the consultant's M0-M4 timing runs") that nothing worked on, production's 40 sat held by default with no hold item behind them, 191 of 196 code clusters were held behind box chains rooted in those live boxes, and the few startable clusters counted as staffed because an item pointed at a worktree stuck in the land queue. Every check was satisfied while plan progress barely moved (2342 to 2345 of 3298 boxes). The operator's ruling of 2026-12-08T05:52Z allows every live target (bench, hostinger, the VM fleet, production); there are no real customers yet. The command analyzes, unblocks, and repairs its own blind spots each time it runs.

## What to do

Filter: `$ARGUMENTS`. When non-empty, keep only rows whose target, plan, box, cluster, worktree or blocker matches it, and say how many rows each table hid.

### 1. Repair last run's blind spots first

The first table lists the open entries of `agent/ledgers/unblock-blindspots.jsonl` (a row with no `fixed_by`). The `proof-speed ranking` entry is step 5's and is skipped here. For each other open entry, start one writer in a lease (`subagent_type` general-purpose, model sonnet) that extends `scripts/dev/unblock_facts.py` with the missing table or column and adds a fixture test to `.ci/rediacc_ci/tests/test_dev_unblock_facts.py`, red first. The brief carries `Owns: scripts/dev/unblock_facts.py, .ci/rediacc_ci/tests/test_dev_unblock_facts.py`, the accept command `uv run --no-project --with pytest --with pytest-xdist --with pytest-timeout python -m pytest -n 2 -q .ci/rediacc_ci/tests/test_dev_unblock_facts.py` at rc 0, the lease rules (commit only through `./run.sh worktree commit --msg - -- <paths>`, never push, branch, cherry-pick or touch `agent/**`), and the queue step `./run.sh worktree land --queue <lease-id> --me <me>`. Several open entries go to one writer, since they share the two files. Track it with `worklist.py --add` and `--lease` to the real agent id. Once its commit lands, close each entry with `python3 scripts/dev/unblock_facts.py --mark-fixed '<seen text or a unique prefix>' <landed sha>`.

### 2. Name the top blockers

In plain words, list the five blockers that free the most boxes, from the tables: a held or unstaffed live target counts its startable boxes; a chain root counts its "Boxes held"; a STARVING or RELEASABLE hold counts what its target or cluster holds; a deferred lease counts the items and boxes in "Staffed but stuck". One line each: what it is, how many boxes it frees, and who can clear it (this session, or the operator).

### 3. Ask the operator only what is theirs

A decision is the operator's only when the answer changes what happens next and the code, the rulings or a sensible default cannot settle it: product intent, risk acceptance, spending, anything outward-facing or irreversible. A question the session can answer by running something is a task, not a question. Before asking, grep the plans and `git log --grep` for an earlier `ASKED:` ruling on the same point.

- When the away line above says off, ask with `AskUserQuestion` under the rules of `.claude/commands/ask.md`: one or two plain sentences of background before each question, the recommended option first and labelled `(Recommended)`, each option naming its consequence, the rejected alternative on the ballot, at most four per call.
- When the away line says ON, ask nothing: park each decision with `worklist.py --defer <me> <id> '<question> DEFAULT: <action>'` (an `--add` first when no item tracks it), and carry on with the default.
- When nothing survives the filter, say so in one line. That is the common case.

### 4. Act on everything the session can decide

Do these in this turn, in one message where they are independent:

- **STARVING holds of this session**: release each one. Tick the hold item with the evidence `released: <its condition> was not moving (<why column>); /unblock <UTC minute>`, then staff what it held (next bullets). A hold whose reason still stands gets a fresh `until:` clause that names something moving (a queued lease, an item with a live worker) instead of the stale one.
- **RELEASABLE holds**: tick each with the evidence `until <condition>, hold released`.
- **EXPIRED holds**: tick each with `expired: prose hold past its window, holds nothing`. They clutter the store and the next reader.
- **Held or unstaffed live targets**: every target is allowed, production included (ruling ASKED:2026-12-08T05:52Z), so production is never treated as held by default: an unstaffed production row is staffed like any other. Start the runners for each one with startable boxes: bench, hostinger and the VM fleet through one `./run.sh worktree proof cycle --me <me> --targets <list>` run from the proof tree, production through a `runner:prod` item with its own runner, following `.claude/commands/writers-now.md` (proof cycle and production sections). Record a `runner:<target>` item per target and lease it to the real worker id.
- **Staffed but stuck**: for each deferred lease, read its blocker. A check area whose repair is already queued takes `./run.sh worktree land --queue <lease> --me <me> --repair <area>`; a lease waiting on another lease waits; a hand conflict takes `./run.sh worktree refresh <lease> --resolve` in a lease writer; a do-not-land hold is re-read against its reason and, when that reason no longer holds, the hold item is ticked and the lease re-queued.
- **Chain roots the session can clear**: a root of class "startable code box" gets a writer now (`worklist.py --writers-now-start` or a lease writer with the cluster's Owns); a "lead box" root is the lead's own step and is done in this turn when it takes minutes; a "landing" root is landed with `./run.sh worktree land <id> --all --me <me>` once its spot-check passes; a "live target" root rides the runner started above.

### 5. Consult Fable on proof-cycle speed

Every run, spawn ONE read-only Agent: `subagent_type: "Plan"`, `model: "fable"` (when the Agent tool offers no `fable` model, use `opus` and say so in the report). Its brief carries:

- the "Proof cycle timings" tables above, verbatim;
- the code to read: `.ci/rediacc_ci/dev/proof_cycle.py` (the cycle's steps: freeze, preflight, prepare, drills, vm, bench, `live:<target>`), `.ci/rediacc_ci/dev/worktree_proof.py` (the proof tree), and `.ci/rediacc_ci/tests/test_dev_proof_cycle.py`;
- every blind-spot ledger entry whose `seen` mentions the proof cycle, including the previous `proof-speed ranking` row, so it can judge whether the last top change helped;
- the ask: the ranked top three changes that cut the proof cycle's wall time, each with the estimated seconds saved per cycle, the files it touches, a control that proves the saving (a test or a timed run that fails without the change), and which of the three can run in parallel with each other. Read-only: it edits nothing.

Then staff the top-ranked change as a lease writer (sonnet, its files as `Owns:`, its control as the accept command, the lease rules and the queue step of step 1), unless an open worklist item or a live writer already holds that change; track it with `worklist.py --add` and `--lease` to the real agent id. Record the ranking so the next run can measure it:

```
python3 scripts/dev/unblock_facts.py --record 'proof-speed ranking' '<UTC minute>: 1) <change> ~<n>s, files <...>; 2) ...; 3) ...; staffed: <item id or the item already holding it>; cycle wall before: <newest cycle wall from the table>'
```

The `proof-speed ranking` entry stays open until the change it staffed lands. Once it has, close it with `--mark-fixed 'proof-speed ranking' <landed sha>` and compare the next cycle's wall against the one recorded.

### 6. Improve the command

Before the report, look back at this run: anything that mattered to unblocking which the tables did not show (a source they missed, a hold shape they did not parse, a count that turned out wrong when acted on, a step that needed a lookup by hand). Record each with:

```
python3 scripts/dev/unblock_facts.py --record '<what was not shown, with the exact command and output that revealed it>' '<the table or column that would have shown it>'
```

The next call repairs it in step 1. Nothing noticed is a valid outcome; say so in one line.

### 7. Mark the run

After steps 4 and 5 have acted, append this run's marker so the Stop hook's `starving-hold` check stands down for 20 minutes while the released holds and started runners take effect:

```
python3 scripts/dev/unblock_facts.py --mark-run --me "${CLAUDE_CODE_SESSION_ID:0:8}"
```

It appends `{"at": "<UTC second>", "me": "<prefix>"}` to `agent/ledgers/unblock-runs.jsonl`, and the gatherer's "Last /unblock run" line reads it back on the next call. Mark the run only when step 4 ran; a run that stopped before acting leaves the check armed.

### 8. Report in one screen

The top blockers with the boxes each frees, what this run released, started and re-queued (item ids and worker ids), the questions asked or parked with their DEFAULT, the Fable ranking with the change staffed from it (and the model used), the blind spots recorded, and the writer started for last run's blind spots. Keep the gatherer's tables as printed when quoting them; do not recompute numbers.
