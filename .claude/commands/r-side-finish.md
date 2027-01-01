---
description: Finish a side session started with /r-side-start. Runs the landing's own check (verify-changed.ts --changed) in its lease, refuses a red floor or a dirty tree and names what is red or dirty, otherwise queues the lease for landing (land --queue) and marks the claim queued; the claim keeps the lease for the side session's whole life.
argument-hint: "<name>"
allowed-tools: Bash(./run.sh side finish:*), Bash(./run.sh side end:*), Bash(./run.sh side status)
---

## Side sessions now

- Claims: !`./run.sh side status`
- Arguments: `$ARGUMENTS`

## What to do

1. With no name, take it from the claims above; with several, ask which one.
2. Before finishing, the side session has reported its summary and run the checks this session sent back (its rules file, *Finishing*). If it has not, send it that list with `SendMessage` and wait.
3. Run `./run.sh side finish <name>` and read `FLOOR verify-changed rc=<n>`.
   - rc 0: the output shows the queue entry and `queued <name>`. Report the entry; the land queue does the rest, and this session's writers may take the area again. The claim stays, marked queued: one side session, one lease.
   - A refusal (red floor, uncommitted paths, or a refused `land --queue`) keeps the claim. Send the side session the exact red lines or the dirty paths with `SendMessage`, and run the finish again once it reports the fix commits.
4. A follow-up plan in the same side session continues with `./run.sh side resume <name> --item <id>`, never a second `/r-side-start`. `./run.sh side end <name>` drops the claim once the lease holds no unlanded commit (it refuses and names them otherwise); run it when the side session is over for good.
5. The tmux window stays open; tell the operator it can be closed once the side session has nothing left to say.
