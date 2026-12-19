---
description: Plain-language status for the operator coming back after a while. Says what shipped (grouped by product feature, from git log on the branch and its submodules), what is waiting and why (finished but not landed, held live runs), what needs the operator's decision (open `[?]` items with their DEFAULT) and what runs right now, on one screen, then a table of the four trees and what each is doing, and a table of the open Promoted boxes by group with what each group waits for. Reads only; changes nothing. Free text after the command is a time window (`since 14:00`, `last 6 hours`) or a topic filter.
argument-hint: "[window or topic: 'since yesterday', 'last 6 hours', 'backup'; omit for since the last /brief]"
allowed-tools: Bash(python3 scripts/dev/brief_facts.py:*)
---

## Facts, gathered (read-only)

!`python3 scripts/dev/brief_facts.py`

## What to do

Write one status for an operator who has been away. The gather above used the 24 hours default; the operator's text is never spliced into that shell line, since a quote in it would break out of the quoting. Window: `$ARGUMENTS` if given. When it reads as a time ("since 14:00", "last 6 hours") and holds nothing but letters, digits, spaces, colons and dashes (the gatherer's own window alphabet, so no quote can reach the shell), run the gatherer again through the Bash tool as `python3 scripts/dev/brief_facts.py --since '<that window>'` and use its output instead; it applies the window to the branch and to every submodule checkout, so submodule commits not yet in a gitlink appear. When the text is a topic, or the gatherer refuses it as a window (rc 2: it admits only date words such as `yesterday`, `monday`, `dec 1`, `noon`, numbers and units, so `backup` is refused), keep the 24 hours facts gathered above and use the text as a topic filter: filter every section to matching topics and say how many entries it hid. Read `STATE.md` only for what is running and held.

Output, in this order, nothing else:

0. **Progress**: the "Progress bars" fact copied verbatim inside one fenced code block (the bars, legends, change since the last brief, queue and tree bars, and the codeable-now list), so the glyphs line up. Do not recompute or round its numbers. Under the block, one plain sentence naming the slice that moved most and the biggest lever among the codeable and live slices.
1. **Shipped**: what landed in the window, grouped by product feature (backups, licensing, the website, the CLI, CI speed, and so on), one short line per feature saying what now works or what changed for a user. Skip chores, ledger rows, review records and landing bookkeeping unless they are all there is.
2. **Waiting, and why**: work that is finished but not landed, and live runs that are held, each with the reason in plain words.
3. **Needs a decision**: each open `[?]` item as a plain question with its DEFAULT and when that default executes. Omit the section when there are none.
4. **Running now**: background work in flight, what it does and roughly when it reports.
5. **Trees**: one small table, always present, from the "Trees", "Land queue" and "Leases" facts. One row each for the development tree (the main checkout), the landing tree, the proof tree and the lease worktrees, with columns: tree, where and on which branch or snapshot, and what is happening there now in plain words (what is landing or being committed, how far ahead of GitHub, whether a PR is open or merged and its release state, which live targets the proof tree is running, how many worktrees hold unlanded work and what holds them). An idle tree says idle and why.
6. **Box status**: one table built from the "Box status" facts, always present. Their source is the newest writers-now survey's facts file (`/tmp/writers-now/<branch>-<stamp>Z.facts.json`, named on the fact's "Survey:" line); a line that says "markdown survey (no facts file)" was read from the survey's markdown instead, and a "dry run" label means the survey recorded no round. Columns: group in plain words, open boxes, what the group waits for, who moves it (the session, a writer, the landing tool, the proof cycle, a push or the PR, the clock, the operator). Rows in this order: code present and only owing a tick, code landed but unticked, code in a worktree, code ready to write, the session's own steps, code behind other boxes, one row per live target (bench, VM fleet, hostinger, production) with its startable count from the live-targets table, GitHub, time, the operator's decisions, then a total row carrying the done and total counts from the progress lines. Say under the table which group is the biggest lever and what starts it. When the facts say no survey exists, print the progress lines alone and say the table needs a `/writers-now` round first.
7. **Worklist health**: the "Worklist health" fact's counts in two or three plain lines: open rows by state, how many have been idle over 7 days, where they came from, and the commonest openings among the oldest. When the over-7-days count is in the hundreds, say so plainly and name the retirement verb (`worklist.py --retire`, agent/plans/PLAN-worklist-retirement.md) as the way to drain it.

Rules:

- Name every piece of work by what it does, in plain words. An internal code (box id, lease number, item id, commit sha) appears only in parentheses, and only when the operator needs it to act (to answer a `[?]`, to land a lease).
- No writer letters (W3, R7 and the like), no plan or box jargon, no gate names unless a gate is the news.
- Sections 1 to 4 take at most one screen, about 25 lines; drop the least important line before exceeding it. The trees table of section 5, the box status table of section 6 and the worklist health of section 7 come on top of that budget.
- No questions, except the decisions listed in section 3. End after section 7, with no offer of further help.
- The gatherer itself writes two things, and nothing else: a dry-run writers-now survey under `/tmp/writers-now/` when the newest one is missing or older than 30 minutes and the 120 s expansion still has room for a compile (it records no round; with no room the stale survey is used and its age said), and one line in `.ci/cache/brief/progress-history.jsonl` that the next brief's "since last brief" column reads.
- Read-only: the one allowed command is `python3 scripts/dev/brief_facts.py`, already run above, and its `--since` rerun for a time window. Never tick, lease, commit, land or edit anything.
