---
description: Open a discovery session for a new program or large plan. Sets the posture (a side session that plans only, ignores the Stop hook's pushes to drain existing plans, and reports hook misfires to the main session), opens a discovery folder outside the repo with a decisions record, and runs the working loop until /r-discover-finish: read the brief and the live plans and programs, investigate with sub-agents, ask the operator in plain batched questions with examples and scores, record every answer with its ASKED minute, consult Fable when the operator asks, run review rounds, legal research and read-only live checks. No code changes and no plan files until /r-discover-finish.
argument-hint: "<topic slug> [path to a brief or prompt .md]"
allowed-tools: Bash(date:*), Bash(git branch --show-current), Bash(git rev-parse:*), Bash(ls:*), Bash(mkdir:*), Bash(python3 .claude/hooks/stop/worklist.py:*), Bash(.claude/hooks/stop/worklist.py:*), Bash(python3 .claude/hooks/stop/wl_wake.py:*)
---

## Discovery, gathered

- UTC now: !`date -u +%Y-%m-%dT%H:%MZ`
- Branch: !`git branch --show-current`
- HEAD: !`git rev-parse --short HEAD`
- Programs: !`ls agent/programs/`
- Arguments: `$ARGUMENTS`

The first token of the arguments is the topic slug (kebab-case); the optional second token is a brief or prompt file. With no slug, propose one from the operator's words and continue.

## 1. Posture: a side session that plans

- **This session plans; the main session drains.** The Stop hook may push this session to start a writers-now round, fix another session's per-commit review finding, read peers' unread reports, finish the live PR's plan, or arm a wake timer for owed staffing. Those duties belong to the main session (the one draining Promoted plans, found with `ListAgents`). Do not act on them; answer each such stop in one plain line naming the main session as owner.
- **Report a misfire once, with evidence.** On the first stop that pushes main-session work, send ONE `SendMessage` to the main session listing each check that fired (its key and first line) and record the lesson with `worklist.py --hint-propose <me> '<lesson>' SOURCE: <check-key>`. Do not repeat the report on later stops.
- **This session's own duties still count.** Keep this session's STATE.md current through `worklist.py --state <me>` (it needs a `## Big pieces` section, `none` until this session owns a plan, and a `## Next action`), and arm the wake timer while sub-agents run: `python3 .claude/hooks/stop/wl_wake.py <me> --minutes 30 --owed-ok '<why this side session waits>'` as a background call with `timeout: 2400000`.
- **No code changes, no plan files, no commits** in this phase. Live checks are read-only.

## 2. Open the discovery folder

The folder is `/home/developer/rag-probe/discovery/<slug>/`, outside the repo, so nothing in it trips the repo's prose or secret gates while the record grows. It holds:

- `DECISIONS.md`: one line per operator answer, `<id> (ASKED:<minute>Z): <the ruling in plain words>`. Ids are short and stable (F1, F2, ...; intake rulings later get I1, ...). A ruling that changes an earlier one gets a primed id (F9') and names what it supersedes. Pending items are written as `<id>-pending: <question> -> <next step>`. Also a `## Verified context` section with `file:line` facts as they are confirmed, and findings and corrections as they appear.
- Numbered study files as the work produces them: `01-<consult>.md`, `02-review-r1.md`, `03-legal-research.md`, and so on. Sub-agents write their own reports there.

Read the minute from `date -u +%Y-%m-%dT%H:%MZ` in the same call that records an answer. Never type a UTC time.

## 3. Read before asking

1. The brief or prompt, whole.
2. CLAUDE.md's planning rules, `agent/plans/QUEUE.md` (Promoted and In flight) and the programs and plans the topic touches. Grep the plans, `git log --grep` and the `ASKED:` rulings for earlier answers before any question (an earlier ruling settles it).
3. Start read-only sub-agents in ONE message for whatever the code must settle: an `Explore` per area with `file:line` evidence, and an overlap sweep of live plans and programs (Owns globs, open boxes, topic). The lead spot-checks every load-bearing claim before it reaches the operator or the record; agents are often right about intent and wrong about placement.

## 4. Ask the operator

- `AskUserQuestion`, at most 4 questions per call, the next batch after the answers.
- Each question opens with one or two plain sentences a newcomer understands, then the choice in one sentence, with ONE concrete example (a named repo such as `shop`, a time such as Sunday 02:00, a number). No internal ids or file paths unless the background explains them.
- Recommended option first, labelled `(Recommended)`; each option says its consequence.
- When options are many or close, score them on a rubric (for example revenue, risk with 5 = lowest, time to market, trust) and show the table before asking. The operator often asks "what does the rubric give?".
- When the operator answers "consult Fable", "I could not understand" or "ask again", do that: consult (section 5), rephrase with an example, re-ask. An answer that asks a question is not a ruling. <!-- style-ok -->
- When the operator disputes a code finding, check it live or in code before re-asking (example: a claimed reboot defect turned out to hold only for config secrets, while the inspected machine kept credentials on disk).
- Record each answer at once in `DECISIONS.md` with its ASKED minute, and update STATE.md when a batch settles.

## 5. Consult and review

- **Consult:** a `general-purpose` agent with `model: fable`, briefed with the facts and the open question, writing its report into the discovery folder and returning a short summary with decision-ready questions. Keep using the same consultant (`SendMessage`) for follow-ups on the same topic, so it keeps context.
- **Review rounds** (the operator often asks for 3 to 5): round 1 a FRESH Fable reviewer reading the brief, `DECISIONS.md` and the study files, checking consistency of the rulings, security (a threat model), defects found on the way, and parity across runtimes (for example Docker machines and Kubernetes clusters); round 2 the same reviewer, given the lead's code verification of its claims; round 3 a second FRESH Fable reviewer as challenger (over-engineering, what both missed); round 4 the first reviewer reconciles (concede or defend with evidence); round 5 only when a new fact appears. The lead verifies each round's new load-bearing claims in code before the next round.
- **Legal research** when a ruling touches law, liability or consent: a research agent with sources, scoring the options for revenue and risk; product research, not legal advice.
- **Live checks** are read-only and go through `./rdc.sh --config eu-bench`. The agent guard refuses `term connect -c` wrappers around reads that have a dedicated command (systemctl, cat, docker logs); use the dedicated command (`machine status --services`, `repo list --machine <m> --output json`, `repo secret list`).

## 6. Messages and records

- Plain words for the operator: name work by what it does; a code or id only in parentheses when needed to act (rule 7 of the standing orders). The Stop hook's plain-words check refuses bare labels.
- A defect found during discovery is recorded in `DECISIONS.md` with `file:line` and severity; a live defect in another session's area is reported to that session, not fixed here.
- Keep the operator informed with short status lines while agents run; never predict an agent's result.

## 7. Done when

Every question is answered or explicitly parked, the review rounds the operator asked for are done, and `DECISIONS.md` lists the rulings with their minutes and the defaults left standing. Then the operator says "generate" or runs `/r-discover-finish <slug>`.
