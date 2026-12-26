---
description: Run the proof loop. Switches the Stop hook to the `proof` level (as /r-pause switches it to off), runs full proof cycles from the proof tree with the VM, bench and hostinger lanes side by side, ticks what a run really proved, reports in at most eight lines, and after every full cycle makes one measured improvement to the biggest cost, this command included. Free text after the command limits the targets (`bench`, `vm hostinger`) sets the number of cycles (`once`), or works through a night with nobody at the keyboard (`afk`).
argument-hint: "[targets, `once` and/or `afk`, e.g. 'bench once' or 'afk'; empty = every target, cycle after cycle]"
allowed-tools: Bash(date:*), Bash(git branch --show-current), Bash(grep:*), Bash(python3 .claude/hooks/stop/worklist.py:*), Bash(python3 .claude/hooks/stop/wl_wake.py:*), Bash(python3 .claude/hooks/stop/wl_away.py:*), Bash(PYTHONPATH=.ci python3 -m rediacc_ci.dev.proof_auto --dry-run), Bash(python3 scripts/dev/proof_stats.py:*), Bash(./run.sh worktree proof cycle:*), Bash(./run.sh worktree landing --status), Bash(./run.sh worktree land --queue --status), Bash(git log:*), Bash(git diff:*), Bash(git status:*)
---

## Now

- UTC now: !`date -u +%FT%H:%MZ`
- Branch: !`git branch --show-current`
- Away: !`python3 .claude/hooks/stop/wl_away.py status`
- Effort in force: !`grep -m1 '^effort:' agent/plans/QUEUE.md`
- May a run start: !`PYTHONPATH=.ci python3 -m rediacc_ci.dev.proof_auto --dry-run`
- The last cycles: !`python3 scripts/dev/proof_stats.py --history 5`
- The last four days: !`python3 scripts/dev/proof_stats.py`

## What to do

The operator invoked `/r-proof $ARGUMENTS`. It moves plan steps from "code landed" to "proven on a real target", and each cycle leaves the next one cheaper. It starts no code writer, no new worktree and no survey (operator order 2026-12-22, agent/plans/PLAN-proof-auto.md).

### 1. Switch the level

`python3 .claude/hooks/stop/worklist.py --queue-set <me> effort=proof -- operator /r-proof <UTC minute>`, then commit `agent/plans/QUEUE.md` by path between two landing batches. At `proof` the hook asks for no other work and still blocks on real problems. The operator typing `/r-proof` ends a standing pause; nothing else does. `/r-pause` ends the loop, and the next cycle is then not started.

### 2. Start the cycle, every lane at once

One cycle holds the proof tree at a time, and its lanes run side by side: `./run.sh worktree proof cycle --me <me> --at <sha> --targets vm,bench,hostinger`, as a background call with `timeout: 7200000`.

- **The snapshot** is the newest commit that no running land batch is still checking: the development tip when no batch runs, else the commit before that batch's first pick.
- **What is left out**: a target whose steps are all proven or all wait on an unfinished step. `vm` is named only when an owed step waits on a VM proof, since its lane is the longest.
- **May it start**: the "May a run start" lines above. A refusal for a lock or a pause is final for now. A refusal for load waits for the next look; the wake timer brings it.
- **Hostinger** runs its checks at any hour. An engine update there restarts every repository, so it runs only between 02:00 and 06:00 German time and starts early enough for the restart to begin by 05:15. No check forks, enters or changes a repository of the `protected` list at any hour. The proof tool enforces both from the `protected` list in `.ci/config/proof-tiers.json` (`.ci/rediacc_ci/proof/protected.py`): a refused step prints `held` with the reason, runs nothing and reds nothing. Hand-typed commands are not covered by it, so the same limits are kept by hand there.
- **Never**: production as an automatic lane, wiping production or hostinger data, a check loosened to go faster.

### 3. Use the time while it runs

The lanes take minutes to an hour, and the session is free. In parallel, without touching the proof tree:

- the improvement chosen at the end of the previous cycle (step 5), written inline with its failing test first;
- the hand-run checks of the open plan steps, which no cycle collects: `/r-drill` (`.claude/commands/r-drill.md`) for each target the running cycle does not hold;
- read-only agents, several in one message, for independent questions: why a step went red, what an untimed stretch of the last run was;
- the reds of the previous cycle that need a code fix;
- the red GitHub jobs without a mark (`python3 scripts/dev/red_jobs.py check`).

A stop that waits arms the wake timer: `python3 .claude/hooks/stop/wl_wake.py <me> --owed-ok '<what runs>'`, as its own background call with `timeout: 2400000`.

### 4. Tick what was proven, and report

- A step is ticked only when its own accept text matches what ran, the code it names is on the snapshot, and every step it depends on is done. The cycle prints a tick line for each verified row; **a line carrying `DEPS-WAIVED` is not run**. The step waits, and its unfinished prerequisite is named (rulings ASKED:2026-12-22T04:37Z).
- A receipt that proves less than the step asks (a smoke run for a step that asks for screenshots) ticks nothing, and the step's accept line is a finding.
- Ticks are committed between two landing batches, never during one.
- A red step stops only the steps that depend on it, and runs again only after something it depends on has changed (CLAUDE.md rule 3, *A failure stops only the work that depends on it*).

The report has at most eight lines, in plain words: the snapshot and the minutes per lane, how many steps were proven and what they were, what failed and why, what is waiting and on what, the biggest cost, the improvement made or in hand, the effect of the last one, and when the next cycle starts or why it does not.

### 5. Improve one thing, every full cycle

A full cycle is one whose lanes all ended, red or green. After each:

1. **Read the effect of the last improvement.** `python3 scripts/dev/proof_stats.py --record '<improvement now live, or none>'` writes this cycle's numbers and prints them beside the previous record. An improvement that made its number worse over two cycles is undone with a new commit.
2. **Name the biggest cost** from the numbers and the cycle's logs, in one of these classes: a step proven again though nothing it covers changed, waiting (a lock, load, an access failure found late), a slow step, a red that a check before the run would have caught, steps that no driver can run.
3. **Change one thing.** The open boxes of agent/plans/PLAN-proof-auto.md come first, when one of them targets that cost. The change is small, written inline, has a test that fails without it, and is committed between two landing batches with the before number in its message. A cost that needs a design becomes a box in that plan.
4. **Improve this file** when the cycle showed a line of it to be wrong, missing or unused: at most one edit per cycle, in present tense, committed with the evidence. The limits of step 2 and the tick rules of step 4 are the operator's and are not edited here.

Speed never buys correctness: a gate, a guard, an accept line or a dependency is not weakened by an improvement. When three cycles in a row bring no measurable gain, the report says so and names what would.

### 6. A night with nobody at the keyboard

`/r-proof afk` sets away mode itself (`python3 .claude/hooks/stop/wl_away.py set proof night`, before step 1), and `/r-proof` followed by `/r-afk` gives the same night. The other order does not work: away mode ends at the operator's next message, and `/r-proof` is one.

- **No question is asked.** A decision that is the operator's is parked with its DEFAULT (`.claude/commands/r-afk.md` rule 3), and the loop goes on with what does not wait for it.
- **The loop keeps itself awake.** Every stop of an away night has a wake timer armed, also when nothing runs and the last answer was "not now" for load or "nothing owed": a session with no timer sleeps until morning. Each wake looks again at step 2.
- **The hostinger window is used.** A cycle whose hostinger lane needs an engine update starts so that the update falls between 02:00 and 06:00 local. The VM proof of that engine comes first, so it runs in the evening.
- **Three reds in a row for one cause** end the retries of that step for the night; the other lanes go on.
- **The morning report** is the `## Overnight` section of STATE.md: per cycle one line (time, minutes, proven, red), then the improvements with their numbers, what waits for the operator, and what is still running. The first reply after the operator returns is that report.

### 7. Go again

With `once`, stop after step 5. Otherwise start the next cycle when a step is owed and a run may start, and say in the report when that is. With nothing owed, say what would make a step owed and stop: an empty cycle proves nothing.
