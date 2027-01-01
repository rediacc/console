---
description: Start a side session, a second AI session that works one area of the repo in its own lease and tmux window while the main session keeps draining. Cuts the lease, writes the rules file into the lease's git dir, records the area claim, opens a tmux window named after the side session running the configured Claude command, and types the first prompt: read the rules file, the lead's work orders count as the operator's, no question goes to an absent operator, then wait for the task. Run from the main checkout, inside tmux. Only for a brand-new side session: one side session, one lease.
argument-hint: "<name> <area-glob>... [--main <main session name>] [--task <PR-TASK id>]"
allowed-tools: Bash(./run.sh side start:*), Bash(./run.sh side resume:*), Bash(./run.sh side status), Bash(date:*)
---

## Side sessions now

- UTC now: !`date -u +%Y-%m-%dT%H:%MZ`
- Claims: !`./run.sh side status`
- Arguments: `$ARGUMENTS`

## What to do

1. Read the name and the area globs from the arguments. With none, ask the operator for a short lowercase name and the area (for example `cyber` and `packages/www/**`). A side session working a submodule names its area under `private/<sm>/**`.
2. Pass `--main <name>` with this session's own name (the one `ListAgents` shows), so the side session's `SendMessage` reaches it, and `--task <id>` with the epic the side work rides. Then run `./run.sh side start <name> <area-glob>... --main <name> --task <id>`.
3. Read its output. `lease`, `rules` and `window` lines mean the window is up and the first prompt was typed. A refusal names the reason: an existing claim on the name, an area another side session holds, a refused lease cut, or a prompt that never showed (then type the printed `tmux send-keys` line).
   The first prompt carries the operator's standing order of 2026-12-27, so the side session follows the lead from its first turn and asks nothing of an operator who is away. It gives no new rights: production, customer data, payments, secrets, publishing and permission settings stay as they are. Its text is `first_prompt` in `.ci/rediacc_ci/dev/side_session.py`, and the rules file says the same under *Who decides*. While away mode is on, the task also goes into the window with the word that the operator is away.
4. One side session holds exactly one lease for its whole life, and the lead never cuts a lease for a side session by hand. A follow-up plan for an existing name (any claim state, including queued after a finish) is `./run.sh side resume <name> --item <worklist id>`, which holds the claimed lease out of the land queue, marks the claim working and prints the lease path; `start` refuses that name and points at `resume`.
5. Hold this session's own writers off the claimed area until `/r-side-finish` queues it. Tell the operator the window name and the lease path in one line, and say that the task goes into that window.

The template is `.ci/config/side-sessions.template.md`, and the per-area build and check commands and the Claude command are in `.ci/config/side-areas.json`.
