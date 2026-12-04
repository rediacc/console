---
description: Plain-language status for the operator coming back after a while. Says what shipped (grouped by product feature, from git log on the branch and its submodules), what is waiting and why (finished but not landed, held live runs), what needs the operator's decision (open `[?]` items with their DEFAULT) and what runs right now, on one screen. Reads only; changes nothing. Free text after the command is a time window (`since 14:00`, `last 6 hours`) or a topic filter.
argument-hint: "[window or topic: 'since yesterday', 'last 6 hours', 'backup'; omit for since the last /brief]"
allowed-tools: Bash(python3 scripts/dev/brief_facts.py:*)
---

## Facts, gathered (read-only)

!`python3 scripts/dev/brief_facts.py`

## What to do

Write one status for an operator who has been away. The gather above used the 24 hours default; the operator's text is never spliced into that shell line, since a quote in it would break out of the quoting. Window: `$ARGUMENTS` if given. When it reads as a time ("since 14:00", "last 6 hours") and holds nothing but letters, digits, spaces, colons and dashes (the gatherer's own window alphabet, so no quote can reach the shell), run the gatherer again through the Bash tool as `python3 scripts/dev/brief_facts.py --since '<that window>'` and use its output instead; it applies the window to the branch and to every submodule checkout, so submodule commits not yet in a gitlink appear. When the text is a topic, or the gatherer refuses it as a window (rc 2: it admits only date words such as `yesterday`, `monday`, `dec 1`, `noon`, numbers and units, so `backup` is refused), keep the 24 hours facts gathered above and use the text as a topic filter: filter every section to matching topics and say how many entries it hid. Read `STATE.md` only for what is running and held.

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
- Read-only: the one allowed command is `python3 scripts/dev/brief_facts.py`, already run above, and its `--since` rerun for a time window. Never tick, lease, commit, land or edit anything.
