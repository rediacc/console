---
description: Tables of the work in flight and the work held back. Shows every worktree holding unlanded code with its place in the landing queue and why it has not landed, the blockers grouped with the worktrees each one holds, and the Promoted plan progress now, after the queued worktrees land, and after every unlanded worktree lands. Reads only; changes nothing.
argument-hint: "[optional plan or topic filter, e.g. 'run-animations']"
allowed-tools: Bash(python3 scripts/dev/brief_tasks.py:*)
---

## Facts, gathered (read-only)

!`python3 scripts/dev/brief_tasks.py --me "${CLAUDE_CODE_SESSION_ID:0:8}"`

## What to do

Present the tables above to the operator, who wants to see how close the work is to done and what blocks each piece from landing. Filter: `$ARGUMENTS`. When it is non-empty, keep only rows whose worktree, plan, box or blocker matches it, and say how many rows each table hid.

Output, in this order, nothing else:

1. **Progress**: the three-row Promoted table (now, after the queue lands, after every unlanded worktree lands), then the per-plan projection table as given.
2. **Blockers**: the "What holds them" table, with one short plain sentence under it naming the blocker that holds the most worktrees and what clears it (an open check area clears when its repair lands; a worktree waiting on another lands after it; a conflict needs a hand resolution in its worktree; a do-not-land hold stays until it is retired).
3. **Worktrees**: the worktree table as given, in its order.
4. **In flight**: the tasks table, live workers only, as given, with the count line.

Rules:

- Keep the tables as the gatherer printed them; do not recompute numbers. A table the gatherer could not build appears as its one error line.
- Name work in plain words around the tables; worktree ids, entry numbers and box signatures stay inside the tables.
- No questions. Read-only: the one allowed command is the gatherer above.
