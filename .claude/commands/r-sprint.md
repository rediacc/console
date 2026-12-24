---
description: Finish as many tasks as possible as soon as possible, in the scope the operator names. Switches the Stop hook to off so the context stays on the work, finds what is already done, writes everything else in one shared worktree with workflows in dependency order, has a second agent try to refute each part, then lands it with one full check. Free text after the command is the scope (a plan, an area, an item list, `all`), plus `keep` to leave the hook's level alone.
argument-hint: "<scope: plan names, an area, item ids or `all`> [keep]"
allowed-tools: Bash(date:*), Bash(git branch --show-current), Bash(grep:*), Bash(git log:*), Bash(git diff:*), Bash(git status:*), Bash(python3 .claude/hooks/stop/worklist.py:*), Bash(python3 .claude/hooks/stop/wl_wake.py:*), Bash(python3 scripts/dev/step_order.py:*), Bash(python3 scripts/dev/full_check.py:*), Bash(python3 scripts/dev/red_jobs.py:*), Bash(.ci/scripts/ci/ci-trace.py:*), Bash(./run.sh worktree lease:*), Bash(./run.sh worktree refresh:*), Bash(./run.sh worktree land:*), Bash(./run.sh worktree leases:*), Workflow, Skill(workflow-authoring)
---

## Now

- UTC now: !`date -u +%FT%H:%MZ`
- Branch: !`git branch --show-current`
- Effort in force: !`grep -m1 '^effort:' agent/plans/QUEUE.md`
- Progress: !`grep -E '^- (Plans done|Boxes done|Boxes open)' agent/plans/QUEUE.md`

## What to do

The operator invoked `/r-sprint $ARGUMENTS`. The scope is that text and nothing beside it; with no text, ask for it in one question. Typing this command is the operator's yes to workflows of any size the scope needs. It is no yes to a deploy, a permanent deletion, a payment, a release or a landing the operator holds back.

### 1. Clear the desk

- Note the level in force, then `python3 .claude/hooks/stop/worklist.py --queue-set <me> effort=off -- pause: /r-sprint <UTC minute> <scope>` and commit `agent/plans/QUEUE.md` by path. With `keep` the level stays. A sprint's `off` lapses after three hours, so a session that dies leaves no silent hook behind; the same command renews it, at the latest with each new workflow.
- `off` silences the Stop hook and nothing else. Every guard before a command, every commit hook, the commit reviews and every gate stay in force, and none of them is worked around.
- What the hook no longer reminds of is the session's own duty until step 7: one wake timer per wait, each finished agent's report read, a red GitHub run looked at, review findings answered before a push, STATE.md and the resume notes written before each long wait.
- Ask the other live sessions which steps they are writing (`ListAgents`, then one message each), and leave those out. Their answers go into a file for `--without`.

### 2. Find what is already done

Compile the survey (`worklist.py --writers-now-survey <me> <path> --dry-run`), then start one read-only workflow of 6 to 10 agents over the steps of the scope that look finished or unclear: each reads the step whole, finds its code, runs its acceptance commands and answers `done`, `nearly-done`, `code-to-write`, `retired` or what it waits for.

The lead repeats a sample of the acceptance commands, then ticks what is done, with the commit that landed the code. A clause that was not run is named in the tick, and a clause without a test keeps the step open. This comes first because one tick can free many steps behind it (measured), and work that is written but not landed goes before anything new.

### 3. Put the rest in order

`python3 scripts/dev/step_order.py <survey> --verdicts <journal> --without <file> --json <waves>` prints what can be written now in one worktree, in waves, and what holds the rest. In one worktree a step sees the one before it at once, without a landing.

Work that no writer can finish (a live run, a decision, a date) is listed once, by what would release it. A decision is asked for early and in one batch.

### 4. Write it, in one worktree

- One lease: `./run.sh worktree lease --name sprint-<scope>`. A file `HOLD-<name>.txt` in it keeps the clean-up away until the first commit; it is never committed, and it is deleted before the landing.
- One workflow with up to six tracks. A track is a chain of steps that share files or build on each other, and no two tracks own the same file. Each part is two or three steps for one agent, and the next part starts from the commits of the one before.
- After each part a second agent tries to refute it: every clause against the code, the acceptance commands run again, and a hard look for skipped clauses, tests that cannot fail, missing permission checks, data of another organization and swallowed errors. It repairs what it can prove with a failing test and reports the rest.
- The brief of each agent carries: the worktree as the only place to work, the files that belong to others, tests first, one commit per step with its trailers, the lock for migration numbers, English texts only, no generators, no cloud, no machine, no key, and "a decision the plan does not make is reported, never invented".
- Sonnet for ports, tools and sweeps; the session's own model where the step creates a rule, a schema or a security boundary.

### 5. Close the gaps

Read every open step and every finding of the workflow. A security gap, a wrong refund or lost data is fixed before anything lands. The other findings are grouped and written in the next workflow, with the steps that became writable. Repeat steps 3 to 5 until only work is left that waits for something outside.

### 6. Land once

1. One round for what the tracks left out on purpose: the other languages, then the generators, then the migration numbers.
2. The cheap questions before the landing, side by side, each with its own exit code: formatter, types, prose, contract, hashes, the package tests that were touched, and `wl_review.py --check`.
3. One landing (`./run.sh worktree land <id> --all --me <me>`), then the full check, the push and the GitHub errors as in `/r-writers` steps 7 and 8, with the backup drill for the same commit before the push.
4. Ticks after the landing, each from its own acceptance commands on the landed tree.
5. The live checks bundled per target: one deploy, then the whole list of that target (`/r-drill`).

### 7. Give the desk back

Restore the level noted in step 1 (`--queue-set <me> effort=<level>`), commit it, and read what the hook says at the first stop. This happens when the scope is done, when only outside work is left, and before the operator's next order that is not part of the sprint.

## How to go fast without breaking anything

- Independent commands run side by side in one call; heavy ones go through `lease_weight.py --heavy`. One full check at a time on the machine.
- While a workflow writes, the lead lands small fixes, reads reports and answers other sessions. An idle lead is a missed hour.
- Never faster by a weaker check, a skipped test, a suppressed finding or a tick without its proof.
- New plans wait until the sprint has landed, or the list grows faster than it shrinks.

## Report

At the start, after each workflow and at the end, in plain words and on one screen: steps done and open before and now, what works now that did not before, what the second agent caught, what waits and for whom, and the decisions the operator has to take. No promise of a time that has no basis.
