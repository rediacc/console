---
description: List the side sessions started with /r-side-start - each one's name, lease, claim state (working, queued, landed), claimed area, unlanded commit count, whether its tmux window is alive, and its age. Reads only.
allowed-tools: Bash(./run.sh side status)
---

## Side sessions

!`./run.sh side status`

## What to do

Report the list in plain words, one line per side session. Call out a dead window whose lease still holds unlanded commits (the side session stopped; `/r-side-finish <name>` lands what it committed, or the operator restarts it), and a side session older than a day with no unlanded commits (likely idle; ask the operator whether to finish it).
A queued claim whose lease still holds unlanded commits is waiting on the land queue; a landed one (queued, nothing unlanded) is ready for `./run.sh side end <name>` or `./run.sh side resume <name> --item <id>` for a follow-up plan. A follow-up never gets a second lease.
