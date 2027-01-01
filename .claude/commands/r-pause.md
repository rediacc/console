---
description: Pause the session for an operator break (a restart, an update, a trip): switch the Stop hook to off, start nothing new, let running sub-agents finish and record what they left, cancel the session's crons, and write a resume point. Resuming restores the effort level the pause replaced and continues from STATE.md.
argument-hint: "[note]  (free text kept as the pause reason)"
allowed-tools: Bash(date:*), Bash(git branch --show-current), Bash(grep:*), Bash(head:*), Bash(git status:*), Bash(git add -- *), Bash(git commit -F *), Bash(git log:*), Bash(cp /tmp/* .ci/cache/pause/*), Bash(mkdir -p .ci/cache/pause/*), Bash(.claude/hooks/stop/worklist.py:*), Bash(python3 .claude/hooks/stop/worklist.py:*), Bash(python3 .claude/hooks/stop/wl_wake.py:*), Bash(./rdc.sh --config dev ops status), Bash(docker version), CronList, CronDelete, Bash(./run.sh worktree landing --status)
---

## Current state

- UTC now: !`date -u +%FT%H:%MZ`
- Branch (this tree): !`git branch --show-current`
- Branch (landing tree, from the `rediacc-landing.json` record under the git common dir): !`./run.sh worktree landing --status`
- Effort in force: !`grep -m1 '^effort:' agent/plans/QUEUE.md`
- Uncommitted paths (outside agent/): !`git status --short | grep -v ' agent/' | head -20`

## Task: pause for the operator

The operator invoked `/r-pause $ARGUMENTS`. The machine may restart, Docker or the host may be updated, or the operator is simply away: anything not on disk or in git may be gone afterwards, `/tmp` included (a tmpfs on the native host, emptied by every reboot).

1. **Switch the hook off.** Run `worklist.py --queue-set <me> effort=off -- pause: <why>`; the `pause:` note is what makes `off` hold (without it the level is refused). Only `/r-pause` and `/r-sprint` set `off`: the hook then exits at once and runs no check, the FLOOR included, and no proof run starts by itself. Note the level the pause replaces (`on` or `proof`) in the resume point: resume restores that one.
2. **Cancel the session's crons** (`CronList`, then `CronDelete` each): a continue-loop or heartbeat would restart work the operator asked to stop. Keep each cancelled cron's schedule and prompt for the resume point.
3. **Start nothing new.** No sub-agent, workflow, writer wave, live run or background job from here on, and no fix of a finding the hook raises beyond recording it.
4. **Let running sub-agents finish.** Keep the wake timer armed (`wl_wake.py <me>` as its own background call, timeout 2400000) only while one is still running. As each finishes, record what it left without landing it: its worktree path, its commit shas per repo, its verdicts or report file, and any diff it handed back. Copy any result file it wrote under `/tmp` to `.ci/cache/pause/<me>/` (a restart empties `/tmp`). Put the record on its worklist item with `--update`, then `--lease <me> <id> release` so the hook does not chase a finished worker. Background shells keep running unless they only exist to wake the session. The `cp` and `mkdir -p` pre-approvals in `allowed-tools` are `*` globs, which the permission syntax cannot restrict against `..` segments, so the stated limit is a convention: both commands use only `/tmp/<file>` as the source and `.ci/cache/pause/<me>/` as the target, with no `..` in either path.
5. **Commit and write the resume point.** Commit any verified unit already in hand (the CLAUDE.md rule 1 form) and the review records (`worklist.py --review-commit <me>`). Then rewrite STATE.md through `worklist.py --state <me>` with a pause line (why, when), the cancelled crons with their prompts, every lease waiting to land with its result path, and the next actions in order, the first being to land those leases. Commit `agent/plans/QUEUE.md` and STATE.md by path.
6. **Report in one screen**: what finished, what waits to land and where, which level resume restores, and that nothing will start until the operator returns. A cron firing or a timer exit that arrives while paused gets one line saying the session is paused, nothing more.

## On resume

When the operator says they are back, restore the effort level the pause replaced (`--queue-set <me> effort=on` or `effort=proof`, from the resume point; `on` when it names none), recreate any cancelled cron still wanted, check what the break may have changed (`./rdc.sh --config dev ops status` for the VM fleet, `docker version` after a Docker update), and continue from STATE.md's next actions.
