---
description: Finish a side session started with /side-start. Runs the landing's own check (verify-changed.ts --changed) in its lease, refuses a red floor or a dirty tree and names what is red or dirty, otherwise queues the lease for landing (land --queue) and releases the area claim.
argument-hint: "<name>"
allowed-tools: Bash(./run.sh side finish:*), Bash(./run.sh side status)
---

## Side sessions now

- Claims: !`./run.sh side status`
- Arguments: `$ARGUMENTS`

## What to do

1. With no name, take it from the claims above; with several, ask which one.
2. Before finishing, the side session has reported its summary and run the checks this session sent back (its rules file, *Finishing*). If it has not, send it that list with `SendMessage` and wait.
3. Run `./run.sh side finish <name>` and read `FLOOR verify-changed rc=<n>`.
   - rc 0: the output shows the queue entry and `released <name>`. Report the entry; the land queue does the rest, and this session's writers may take the area again.
   - A refusal (red floor, uncommitted paths, or a refused `land --queue`) keeps the claim. Send the side session the exact red lines or the dirty paths with `SendMessage`, and run the finish again once it reports the fix commits.
4. The tmux window stays open; tell the operator it can be closed once the side session has nothing left to say.
