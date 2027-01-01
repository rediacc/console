---
description: Away from keyboard. Marks the operator away until their next message, so no question is put to them, the other live sessions are told, and the sessions keep draining work alone. AskUserQuestion is refused by the pre-ask guard while the mode stands; a decision that is genuinely the operator's is parked as a `[?]` with a DEFAULT, which executes when its window closes unanswered. Reusable; the mode ends by itself at the operator's next message. Free text after the command is kept as the away note.
argument-hint: "[note: why or until when, e.g. 'until morning']"
allowed-tools: Bash(python3 .claude/hooks/stop/wl_away.py:*), Bash(.claude/hooks/stop/worklist.py --list --open:*), Bash(git branch:*), Bash(date:*), Bash(./run.sh worktree landing --status)
---

## Away mode, set

- UTC now: !`date -u +%Y-%m-%dT%H:%MZ`
- Branch (this tree): !`git branch --show-current`
- Branch (landing tree, from the `rediacc-landing.json` record under the git common dir): !`./run.sh worktree landing --status`
- Flag: !`python3 .claude/hooks/stop/wl_away.py set`
- Note: $ARGUMENTS
- Open worklist slice: !`.claude/hooks/stop/worklist.py --list --open 2>&1 | head -30`

## How to work while the operator is away

**With `effort: proof` in force, `/r-proof` says what the night works on** (`.claude/commands/r-proof.md`, section "A night with nobody at the keyboard"). The rules below on questions, parking, recording and the digest hold unchanged, and so does landing what is already queued. Rules 4 and 7 then order nothing beyond the proof loop: no code writer, no survey, no new worktree. The hand-run checks of open plan steps go on at every level: when the live-targets facts show a target nobody runs, `/r-drill` starts its runner.

The operator is away from the keyboard. Nobody reads a question until they return, so a question costs the whole wait. The mode ends by itself at their next message (a typed turn, an interrupt, or a message sent mid-turn); `python3 .claude/hooks/stop/wl_away.py clear` ends it by hand.

0. **Tell the other sessions first**, before any other work (operator order 2026-12-27). `ListAgents` names the live sessions of this checkout and its worktrees (`./run.sh side status` names the side sessions), and each gets one `SendMessage`:
   - that the operator is away, since when, and the operator's own words, quoted, with the note;
   - that no question goes to the operator in any window: what the session can settle is settled and written down, and what is truly the operator's comes to this session with a recommended default;
   - that this session leads, and the next work orders for that session, in order;
   - that the limits stay as they are: production, customer data, payments, secrets, publishing, permission settings.
   The flag itself counts for every worktree of this checkout, so `block_away_questions` refuses a question in their windows as well. A side session cut before 2026-12-27 has an older copy of the hook and knows it by the message alone. When the operator is back, the same sessions are told so in one line, with the answers that concern them.
1. **No questions.** `AskUserQuestion` is refused by `block_away_questions` (chain `pre-ask`). No question goes into prose at the end of a turn either: a report ends with what was done and what runs, never with a request for permission.
2. **Decide what is the session's to decide.** Anything the code, the request, a ruling, `feedback` memory or a sensible default settles is decided now, and the choice is recorded where the operator will read it: the round log's DECISIONS section for a veto in the morning, or the commit message.
3. **Park only what is genuinely the operator's**: product intent, risk acceptance, spend, anything outward-facing or irreversible that no ruling covers. Park it as a deferral whose DEFAULT is the recommended choice, and keep working on everything that does not wait on it:
   `.claude/hooks/stop/worklist.py --defer <me> <id> '<question> DEFAULT: <action> WHY: <reason> HOW: <exact command>'`
   A DEFAULT that must not run before a set instant carries `NOT-BEFORE:<ISO8601Z>`. A question parked here is asked properly, through `/r-ask`, once the operator is back.
4. **Keep draining.** The Stop hook's queue is the work order: plan boxes, live queues (bench and hostinger start at once), landings, reviews, gate runs once per batch. A stop that waits on background work arms the wake timer as its own background call (`python3 .claude/hooks/stop/wl_wake.py <me>`, `timeout: 2400000`). Standing rules are unchanged: operator-only actions (secrets the session cannot mint, purchases, a stable release without `RELEASE_ASKED`) stay parked, and production data is never deleted.
5. **Mark what is finished, every time.** Work that ran green but was never recorded reads as undone to the operator and to the next round. As each piece finishes, record it: a plan box gets `--plan-investigate` then `--plan-tick` with the landed sha and the run's exit code, a worklist item gets `--tick` with its evidence, and a runner's ready `--plan-tick` lines from its evidence file are run as soon as its report is read. Before each long wait, read `worklist.py --box-audit <me> --live-owed` and the evidence files of finished runners, and tick every box and item whose proof is already in hand.
6. **Leave a morning digest.** Before each long wait, `STATE.md` (through `worklist.py --state <me>`) carries an `## Overnight` section: what landed (commit shas), what was ticked, what was decided under rule 2 and where it is recorded, and each parked `[?]` with its DEFAULT and when that DEFAULT fires.
7. **Land and tick, in one loop** (operator order 2026-12-21). Away time is spent on two tracks at once, with few new code writers.
   - **Landing.** Finished work lands first, in the order and by the rules of `/r-writers` steps 7 and 8: the next lease is prepared while the full check of the last one runs, one full check per batch, the push of the tested commit, and every red GitHub job with a cause and a mark by the morning. The biggest wait the logs show is made shorter between two landings.
   - **Ticking.** `/r-drill` (`.claude/commands/r-drill.md`) runs the hand-run checks of every open target and ticks what passed, round after round. Every box whose work already landed is ticked once its own accept check passes (`worklist.py --box-audit <me> --live-owed`, then `--plan-investigate` and `--plan-tick`).
   - **VM proofs beside landing** (operator rulings ASKED:2026-12-21T19:58Z and 20:02Z). VM checks no longer pause landing: they run pinned to one commit from the proof tree (`./run.sh worktree proof cycle --me <me> --at <sha> --targets vm,hostinger`, which runs `vm_check --commit <sha>` in /home/developer/console-proof), and an unpinned `vm:check` in the main checkout is refused while a land runs, since a batch changes the code under it. The VM guests run on cores 12-23 (`machine.slice AllowedCPUs=12-23`: the efficient threads plus two performance cores, room for the full 6-VM fleet), so landing keeps the rest of the performance cores. Avoid starting a 6-VM cluster leg while a land gate run is at its memory peak.
   - **Prerequisites** (operator ruling ASKED:2026-12-22T04:37Z). A proven box whose tick is refused because its plan's `Depends-On:` prerequisite is unfinished is not waited on or waived with `DEPS-WAIVED:`: the session works that prerequisite plan's open boxes (writers for its code, runners for its live steps, ticks for what already landed), then ticks the proven box.
   - **Failures.** Any red met on the way is fixed in the same session, inline when small, otherwise by a lease writer; new code writers stay few, so the landing backlog does not grow.
