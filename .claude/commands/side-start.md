---
description: Start a side session, a second AI session that works one area of the repo in its own lease and tmux window while the main session keeps draining. Cuts the lease, writes the rules file into the lease's git dir, records the area claim, opens a tmux window named after the side session running the configured Claude command, and types the first prompt (read the rules file, then wait for the task). Run from the main checkout, inside tmux.
argument-hint: "<name> <area-glob>... [--main <main session name>] [--task <PR-TASK id>]"
allowed-tools: Bash(./run.sh side start:*), Bash(./run.sh side status), Bash(date:*)
---

## Side sessions now

- UTC now: !`date -u +%Y-%m-%dT%H:%MZ`
- Claims: !`./run.sh side status`
- Arguments: `$ARGUMENTS`

## What to do

1. Read the name and the area globs from the arguments. With none, ask the operator for a short lowercase name and the area (for example `cyber` and `packages/www/**`). A side session working a submodule names its area under `private/<sm>/**`.
2. Pass `--main <name>` with this session's own name (the one `ListAgents` shows), so the side session's `SendMessage` reaches it, and `--task <id>` with the epic the side work rides. Then run `./run.sh side start <name> <area-glob>... --main <name> --task <id>`.
3. Read its output. `lease`, `rules` and `window` lines mean the window is up and the first prompt was typed. A refusal names the reason: an existing claim on the name, an area another side session holds, a refused lease cut, or a prompt that never showed (then type the printed `tmux send-keys` line).
4. Hold this session's own writers off the claimed area until `/side-finish`. Tell the operator the window name and the lease path in one line, and say that the task goes into that window.

The template is `.ci/config/side-sessions.template.md`, and the per-area build and check commands and the Claude command are in `.ci/config/side-areas.json`.
