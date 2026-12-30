---
description: Work on a small budget. For a stretch in which tokens, a usage limit, credits or money are short: finished work still gets checked, committed and pushed, machine time (full checks, VM runs, proof cycles) goes on because it costs no tokens, and everything that costs many tokens waits on a list. No check is weakened. Free text after the command says what is short and until when; `off` ends it. Between /r-pause (nothing runs) and /r-proof (the proof loop with its improvements and hand-run checks).
argument-hint: "[what is short and until when, e.g. 'weekly limit until Thu 22:00', or 'off']"
allowed-tools: Bash(date:*), Bash(git branch --show-current), Bash(grep:*), Bash(git status:*), Bash(git log:*), Bash(python3 .claude/hooks/stop/worklist.py:*), Bash(python3 .claude/hooks/stop/wl_wake.py:*), Bash(python3 .claude/hooks/stop/wl_away.py status), Bash(./run.sh side status)
---

## Now

- UTC now: !`date -u +%FT%H:%MZ`
- Branch: !`git branch --show-current`
- Effort in force: !`grep -m1 '^effort:' agent/plans/QUEUE.md`
- Away: !`python3 .claude/hooks/stop/wl_away.py status`
- Side sessions: !`./run.sh side status`
- Uncommitted paths (outside agent/): !`git status --short | grep -v ' agent/' | head -20`

## What to do

The operator invoked `/r-budget $ARGUMENTS`. With `off`, go to step 6. Otherwise the text says what is short and until when. When it names no end, the stretch lasts until the operator ends it. A session cannot read how much is left of a usage limit: the operator's words are the only source, and no number is guessed.

### 1. Settle it once, at the start

- Put every open question that would stop the work into one round of questions now (`/r-ask`), while the operator is here. After that a question costs a round trip, so a decision with a sensible default is taken and written down.
- Set the level: `python3 .claude/hooks/stop/worklist.py --queue-set <me> effort=proof -- operator /r-budget <UTC minute> <until when>`, and commit `agent/plans/QUEUE.md` by path. Note the level it replaces in STATE.md. A level that is `off` stays.
- At `proof` the hook still asks for a runner per live target. Add one item for the stretch itself and one `runner-hold:<target> until:item:<its id> -- small budget until <when>` per target. A hold lapses after 24 hours and is renewed while the stretch lasts.
- Tell the other live sessions once (`ListAgents`, then one message each): what is short, until when, and one order per session. A session with nothing urgent writes its handover and rests. One that is in the middle of something finishes that piece. Nobody starts anything new.

### 2. What goes on

In this order:

1. A fault in production, lost data or a security hole. Nothing in this command holds that back.
2. Work that is finished: its check, its commit, the full check, the push, and small repairs of what comes out red.
3. Runs that need the machine and no thinking: full checks, VM runs that need no reading in between, proof cycles that start by themselves. The computer costs no tokens, so the stretch is a good time for the long ones.

### 3. What waits

New features, new plans, surveys, workflows, code writers, hand-run checks on live targets, improvements of the tooling, reviews nobody asked for, and everything that bills an outside service. Each goes as one line on the worklist or in STATE.md, with what it needs to start, so that nothing is thought through twice.

A sub-agent is started only when it reads more than the lead would have to, one at a time, on the smallest model that can do the job, and its answer is capped in words. An agent that already knows the topic is asked again before a new one is started.

### 4. How to spend little

What costs is the number of turns times the size of the context, and what each call prints into it.

- **Chain the machine work.** One background call runs the check, pushes when it is green and waits for GitHub. It is read once, at the end.
- **Wait long.** One wake timer with the longest sleep that is safe (`python3 .claude/hooks/stop/wl_wake.py <me> --minutes 110 --owed-ok '<what runs>'`, with a `timeout` above it). No look in between: a finished task wakes the session by itself.
- **Repair in one go.** All reds of a run are read together, repaired together, proven by their own checks, and only then the full check runs again.
- **Print little.** Only the failing lines, only the part of a file that is needed, independent commands in one call.
- **Write little.** A turn that only waited says so in one line. The report comes when something has changed for the operator.
- **Save before it gets long.** STATE.md and the resume notes are written at each milestone, since a context that is lost is read again at full price.

### 5. What is never saved on

Every test and check runs as often as always, and none is loosened, skipped or replaced by a smaller one. A red is not left red because its repair costs something: it is repaired, or it is written down with its cause and named in the report. A guess is not reported as a finding. When the budget does not reach for a proper answer, the report says that, and the work waits.

Some room stays free for the first point of step 2. When the operator says that the budget is nearly gone, commit what is verified, write STATE.md and rest: `/r-pause` does it in order.

### 6. When it ends

On `off`, at the end the operator named, or as soon as they say so.

1. Restore the level noted in step 1 (`--queue-set <me> effort=<level>`), commit it, and close the item of the stretch, which releases the holds.
2. Tell the other sessions in one line, each with its next order.
3. Report on one screen: what went out, what is red and why, the list that waited in the order it starts now, and the decisions taken alone.
