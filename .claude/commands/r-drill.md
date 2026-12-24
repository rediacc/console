---
description: Run the manual checks of open plan steps on the test system, hostinger, the VMs and production, verify each result and tick what passed.
argument-hint: "[bench|hostinger|vm|prod ...] [once] [word of a plan name]"
allowed-tools: Bash(python3 scripts/dev/drill_facts.py:*), Bash(python3 .claude/hooks/stop/worklist.py:*), Bash(git merge-base --is-ancestor:*)
---

## Facts

!`python3 scripts/dev/drill_facts.py --me "${CLAUDE_CODE_SESSION_ID:0:8}"`

## What to do

The operator invoked `/r-drill $ARGUMENTS`. A manual check is a plan step whose proof is a command run by hand on a real target: an `rdc` verb, a drill script, a request, an end-to-end suite. No proof cycle collects it, so it stands still until a session runs it. This command starts no code writer, no survey round and no worktree.

The limits per target are the *Limits* table above, printed from `.ci/config/proof-tiers.json`. No brief and no note adds a limit to it. The brief for a runner, the evidence rules and the tick rules are in [docs/agent-reference/live-runs.md](../../docs/agent-reference/live-runs.md): read it now, before the first runner starts.

1. **Re-check the old notes first.** For each row of *Notes to re-check*, compare the reason with the *Limits* table. A reason the table contradicts is stale: the step goes on its target's list in this round, with a new note `not-run` and the unblocker `target:<name>`. A wrong limit copied from one brief to the next can hold a whole list (measured).
2. **Choose the targets**: the ones in the arguments, else every target with startable checks. A target named under *Held by a cycle* waits for that cycle. The VM checks, and anything that builds or deploys from this machine, wait while *May a local run start* says no; the others start at once.
3. **Start one runner per target, all in one message**, each tracked as a `runner:<target>` item leased to its real agent id. A step that needs the machine of another target goes to that target's runner in the same round and is never noted as blocked.
4. **A failed check stops nothing else.** It is recorded with its command, exit code and log, and only the steps that depend on it wait. A defect it shows is fixed in this session (CLAUDE.md rule 2).
5. **Verify before a tick.** For each reported pass: the log exists and shows the command and its exit code; the command covers the step's accept text clause by clause; the code it proves is on the tip (`git merge-base --is-ancestor`); every step it depends on is done. Then `--plan-investigate` and `--plan-tick`. The ticks are committed in one batch.
6. **Go on.** A runner whose list still has startable checks is resumed, and a free target gets its next list, until every check has run or waits on something a reader can check: another step, a deploy, a time, a target the *Limits* table closes, or the operator. With `once` it ends after one round.

With the operator away (`/r-afk`) the same steps hold: no question is asked, each stop arms the wake timer, and what only the operator can decide is parked with a DEFAULT.

## Report

At most eight lines, in plain words: per target how many checks ran, passed, failed and wait, and on what; how many steps were ticked and the new total; how many old notes were stale; the defects found and fixed; and what only the operator can decide.
