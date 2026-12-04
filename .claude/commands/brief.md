---
description: Plain-language status for the operator coming back after a while. Says what shipped (grouped by product feature, from git log on the branch and its submodules), what is waiting and why (finished but not landed, held live runs), what needs the operator's decision (open `[?]` items with their DEFAULT) and what runs right now, on one screen. Reads only; changes nothing. Free text after the command is a time window (`since 14:00`, `last 6 hours`) or a topic filter.
argument-hint: "[window or topic: 'since yesterday', 'last 6 hours', 'backup'; omit for since the last /brief]"
allowed-tools: Bash(date -u +%Y-%m-%dT%H:%MZ), Bash(git branch --show-current), Bash(./run.sh worktree landing --status), Bash(git log --since='24 hours ago' --no-merges --format='%h %cI %s'), Bash(git log --since='24 hours ago' --no-merges --format='%h %s' -- private/), Bash(python3 .claude/hooks/stop/worklist.py --list --open), Bash(python3 .claude/hooks/stop/worklist.py --status), Bash(./run.sh worktree leases), Bash(git ls-files '*STATE.md'), Bash(head -60), Bash(head -40), Bash(head -30), Bash(head -20), Bash(head -5), Bash(grep -v archive)
---

## Facts, gathered (read-only)

- UTC now: !`date -u +%Y-%m-%dT%H:%MZ`
- Branch (this tree): !`git branch --show-current`
- Branch (landing tree): !`./run.sh worktree landing --status`
- Last 24 hours of commits on this branch: !`git log --since='24 hours ago' --no-merges --format='%h %cI %s' 2>&1 | head -60`
- Submodule commits, same window: !`git log --since='24 hours ago' --no-merges --format='%h %s' -- private/ 2>&1 | head -20`
- Open worklist items (`[?]` = waiting on the operator, `[>]` = running, `[ ]` = open): !`python3 .claude/hooks/stop/worklist.py --list --open 2>&1 | head -60`
- Status table: !`python3 .claude/hooks/stop/worklist.py --status 2>&1 | head -40`
- Leases (finished-but-not-landed work and why it is held): !`./run.sh worktree leases 2>&1 | head -30`
- Session STATE.md files: !`git ls-files '*STATE.md' | grep -v archive | head -5`

## What to do

Write one status for an operator who has been away. Window: `$ARGUMENTS` if given (a time such as "since 14:00" or "last 6 hours" re-runs `git log --since=<that>` for the branch and each `private/*` submodule; any other text filters every section to matching topics and says how many entries it hid); otherwise the time of the previous `/brief` in this session, else the 24 hours above. Read `STATE.md` only for what is running and held.

Output, in this order, nothing else:

1. **Shipped**: what landed in the window, grouped by product feature (backups, licensing, the website, the CLI, CI speed, and so on), one short line per feature saying what now works or what changed for a user. Skip chores, ledger rows, review records and landing bookkeeping unless they are all there is.
2. **Waiting, and why**: work that is finished but not landed, and live runs that are held, each with the reason in plain words.
3. **Needs your decision**: each open `[?]` item as a plain question with its DEFAULT and when that default executes. Omit the section when there are none.
4. **Running now**: background work in flight, what it does and roughly when it reports.

Rules:

- Name every piece of work by what it does, in plain words. An internal code (box id, lease number, item id, commit sha) appears only in parentheses, and only when the operator needs it to act (to answer a `[?]`, to land a lease).
- No writer letters (W3, R7 and the like), no plan or box jargon, no gate names unless a gate is the news.
- At most one screen: about 25 lines. Drop the least important line before exceeding it.
- No questions, except the decisions listed in section 3. End after section 4, with no offer of further help.
- Read-only: run only the commands gathered above, plus another `git log --since` when the window asks for one. Never tick, lease, commit, land or edit anything.
