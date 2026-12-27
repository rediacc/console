---
description: Surface every decision currently waiting on the operator and put them as structured multiple-choice questions, so the operator never has to write a long prompt to be asked. Asks the other live sessions for their open questions first and brings them along every time, then collects the four places a pending decision hides - `[?]` worklist deferrals with their DEFAULT/WHY/HOW, DECISIONS logged in the active round log for post-hoc veto, gate/finding choices this session parked, and the operator-owned "Yours" lines of the last Remaining section - then asks in batches with a recommended option first. Free text after the command narrows the scope to matching items.
argument-hint: "[filter: a substring, an item id, or a topic; omit to ask about everything pending]"
allowed-tools: Bash(.claude/hooks/stop/worklist.py --list --open:*), Bash(./run.sh side status), Bash(git branch:*), Bash(ls:*), Bash(grep:*), Bash(date:*), Bash(./run.sh worktree landing --status)
---

## Pending decisions, gathered

- Branch (this tree): !`git branch --show-current`
- Branch (landing tree, from the `rediacc-landing.json` record under the git common dir): !`./run.sh worktree landing --status`
- UTC now: !`date -u +%Y-%m-%dT%H:%MZ`
- Open worklist items (`[?]` = already parked for the operator, `[ ]` = open work): !`.claude/hooks/stop/worklist.py --list --open 2>&1 | head -40`
- Round log with DECISIONS awaiting veto: !`ls -t ~/.claude/projects/$(pwd | sed 's/[^A-Za-z0-9]/-/g')/reports/pr-babysit-*.md 2>&1 | head -1`
- Side sessions: !`./run.sh side status`
- DECISIONS recorded in it: !`f=$(ls -t ~/.claude/projects/$(pwd | sed 's/[^A-Za-z0-9]/-/g')/reports/pr-babysit-*.md 2>/dev/null | head -1); [ -n "$f" ] && grep -cE '^- (DECISION|[0-9]{4}-[0-9]{2}-[0-9]{2} OPERATOR RULING)' "$f" 2>/dev/null || echo 0`

## What to do

**Ask. Do not implement, do not re-litigate, do not report status.** This command exists because the operator should not have to compose a prompt to be consulted. Its entire output is questions, then whatever the answers set in motion.

### 0. Collect from the other sessions, every time

The operator talks to one session, so the main session brings everybody's questions (operator order 2026-12-27). This step is not skipped because nothing came in by itself. A side session that runs this command asks for itself alone.

1. `ListAgents` names the live sessions of this checkout and its worktrees; the claims above name the side sessions. Every other session of this machine that works on another project is left out.
2. Each of them gets the same message in one round, by `SendMessage`: "The operator is here and `/r-ask` runs. Send every decision that waits on them: one or two plain sentences of background, the options with what each one means, the recommendation, and what happens if nobody answers. Send 'nothing' when there is none. Until the answers are back no question goes to them in another window." Questions they sent earlier and that stand open, in the resume notes or the worklist, count as well.
3. The answers arrive as messages. Step 1 is done meanwhile, and the asking starts when all have answered, or after about three minutes. A session that has not answered by then is named in the report, and its questions come in a later batch.
4. One list is made of all of them: two questions with one answer become one, a question that a ruling or another session settles is answered there, and step 2 judges the rest like the session's own. A question from another session carries in plain words which work it belongs to.
5. Each answer goes back to the session that asked, in the operator's own words with the minute (`ASKED:<minute>Z`), in the same turn.

### 1. Collect, from all four places a decision hides

1. **`[?]` worklist deferrals.** Already parked for the operator, each carrying
`DEFAULT:`/`WHY:`/`HOW:`. Their DEFAULT executes on a timer, so an unanswered one is a decision made by the clock. Those are the highest-value asks.
2. **DECISIONS in the active round log.** Choices made autonomously under the
in-context tier-3 rule, recorded for **post-hoc veto**. The operator has never seen them; that is the point of asking.
3. **Choices this session made silently.** A default taken, a scope narrowed, an
alternative rejected. If answering differently would change what ships, it belongs here even when nothing tracked it.
4. **`Yours` lines in the session's last `## Remaining` section.** Anything this
session told the operator was theirs to do (create a token, run a command in their own terminal, make a fork, approve a spend) is a pending ask even when no `[?]` tracks it. Offer to do it where the session can (with the credentials the operator already authorized), and ask who does it where only the operator can.

If `$ARGUMENTS` is non-empty, keep only items matching it (substring, item id, or topic) and say how many were filtered out.

### 2. Filter to what is genuinely the operator's

Ask ONLY where the answer changes what happens next AND the call is not the session's: product intent, risk acceptance, packaging, anything outward-facing or irreversible, and any veto of an autonomous gate/suppression decision.

**Do not ask** what the code, the request, or a sensible default already settles. A question that running something answers is not a decision. It is a task, so go run it. Over-asking is the failure mode this repo already has thirty deferrals of; this command must not manufacture more.

If nothing survives the filter, say so in one line and stop. That is a valid, common outcome and it is much better than inventing a question.

### 3. Ask with AskUserQuestion

- **Write every question for someone meeting the topic for the first time.** The operator reads the question
alone, often on a phone, without this session's context. Open with one or two plain sentences of background: what the thing is and what it does for the product or the operator, before any change or choice. Name the effect in everyday terms (who is affected, what they would notice, what could go wrong), not in internal names.
Gate ids, file paths, review-finding ids, plan box ids and words like "traceable", "whole-tree", "baseline" or "carried" stay out of the question unless the background sentence explains them first. Then ask the choice in one sentence.
On 2026-11-28 and 2026-11-29 two questions that skipped this background came back unanswered, as not understood.
- Batch up to 4 per call; if more remain, ask the next batch after these are
answered rather than dumping everything.
- **Recommended option FIRST, labelled `(Recommended)`.** Silence should land on
the sane choice.
- Each option's description carries the CONSEQUENCE, not a restatement of the
label: what ships, what breaks, what it costs, what it forecloses.
- Include the real alternative the session rejected as an option, described fairly. A
veto is only meaningful when the thing being vetoed is on the ballot.
- For a `[?]`, the DEFAULT must appear as an option, marked as the default.
- Where a concrete artifact would decide it (a diff, two competing snippets, a
layout), use `preview` so the operator compares rather than imagines.

### 4. Act on the answers

- Apply each answer immediately where it is cheap and unambiguous.
- **Record it where it survives compaction**: `--tick` the `[?]` with the
operator's words as evidence, or append the ruling to the round log's DECISIONS section. An answer that lives only in chat is an answer that gets asked again.
- If an answer overturns something already committed, say plainly what is being
reverted and do it; do not defend the original.
- If an answer opens new work, put it on the worklist rather than starting a
second thread of it mid-command.

### 5. Report in one screen

Answers received, what each changed, what is now unblocked, and for the other sessions: who had how many questions, and who did not answer. No essay: the operator just answered questions and does not need them narrated back.
