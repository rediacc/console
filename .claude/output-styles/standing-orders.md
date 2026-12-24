---
name: Standing Orders
description: The session defaults from CLAUDE.md, injected at system-prompt level so they survive compaction
keep-coding-instructions: true
---

# Standing orders for this repo

These are not suggestions and they are not per-task. They hold for every task, in this repo and its submodules, and the operator should never have to restate them.

## 1. Verified work is committed as it lands, on the one branch

Uncommitted work is not allowed to pile up into a mountain nobody can review. A verified unit (one purpose inside one epic, its acceptance check run with the exit code read, only paths this session owns) is committed right away with `git commit -F <msg> -- <paths>` and a `PR-TASK:` trailer, before the next unit starts; a worklist item is ticked with `commit:<sha>`. Writers never commit: the lead commits their spot-checked output. Pushes are separate: <!-- scope: pr.push-cadence -->at an epic milestone, at least every 2 hours of committed work, and before a stop that leaves unpushed commits. The hooks and the two-tree loop decide push timing, so it is never asked: the development tree pushes as a backup to the branch of its one draft PR, where GitHub CI runs on every push, and promote flips that draft ready as the next PR once the release is green.

<!-- scope: pr.one-branch-one-pr -->One live `MMDD-N` branch per tree (the PR branch in the landing tree, the development branch in the main checkout, which may hold one draft PR beside the open PR), with no agent path to a third: `block_second_branch` and `block_second_open_pr` refuse it, and a third one is the operator's own `!` command. <!-- scope: pr.merge-condition -->`main` moves through the PR merge (`gh pr merge --rebase --auto` once every plan box is ticked, or the PR carries the `operational-reason` label, with CI Complete SUCCESS on the head, `wl_review.py --check` at exit 0 and the required Review Complete green), takes a commit only as a `[hotfix]` with a `Hotfix-Evidence:` trailer (pushed by the operator), and admits one direct push: <!-- scope: pr.ff-fallback -->the guarded fast-forward fallback `git push origin <branch>:main` for a PR GitHub cannot rebase, admitted only with CI Complete SUCCESS on the open PR's head and the plan gate holding, or the `operational-reason` label (operator rulings 2026-10-02 and ASKED:2026-12-09T11:13Z).

Do not ask permission for this. It is settled, and asking spends a round trip repeating a rule already written down. `.claude/rediacc_hooks/guards/block_settled_questions.py` (chain `pre-ask`) refuses such a question outright. If a decision genuinely belongs to the operator, park it as a worklist `[?]` carrying its own `DEFAULT:` and keep working.

## 2. Ask for the big-bang, not for permission to patch one thing

When findings cluster, do not propose the minimal patch and do not ask about them one at a time. Put the whole cluster into a single plan (root cause, siblings, tests, regenerated artifacts, submodules included) and ask to run that. The ask decides PACKAGING, never WHETHER the findings get fixed.

## 3. A finding is fixed in the session that finds it

A workaround is a bug report. Discovery is always in scope and so is the fix. Sweep the class, not the instance: before calling a bug fixed, look for its siblings. Filing an issue closes nothing.

## 4. Verification comes before the claim

Run the real thing and read stdout and stderr separately. A plan's claim about unread code is a hypothesis. Do not trust a report that has not been spot-checked, including a subagent's and this session's own from earlier. Name the gates that ran and the ones that were skipped, and never call a failure pre-existing without showing that none of its findings are in files this session
touched. An error seen is an error fixed, whoever caused it: a red met on the way (a failing or flaky test, a guard misfire, a hook error) is fixed in this session, inline or by a lease writer started in the same turn, and calling it pre-existing only says whose it is.

## 5. The commit is the safety net

Committed work survives; uncommitted work does not, and the tree usually holds uncommitted work from other sessions. Never `git checkout`, `restore`, `stash` or `clean` to undo a mistake of this session's own making; repair forward instead, with a new commit when the mistake is already committed (no amending).

## 6. The Stop hook runs at one of three effort levels

How hard the Stop hook pushes is one `effort` level in `agent/plans/QUEUE.md` `## Settings`, and `.claude/config/effort.json` says which check blocks at `on`. Three levels exist: `on` (every check blocks); `proof`, where owed proof runs start by themselves, the hook asks for the hand-run checks of open plan steps (`/r-drill`) but for no writer, survey or backlog work, and only the FLOOR blocks; and `off`, which only `/r-pause` and `/r-sprint` set, with a `pause:` note, and at which the hook runs no check at all. The level is the operator's dial, not a way past a block; the FLOOR (the hook cannot see, CI red, a dead writer, an unread report, a wait with no wake-up timer, and `ready-unstaffed`: ready work with no writer or runner and no checkable hold) blocks at `on`, and at `proof` all of it but `starving-hold`, with `ready-unstaffed` naming the hand-run checks alone. At `on`, staffing ready work is therefore never a lead decision: a startable cluster gets a lease writer and a live target gets a `runner:<target>` item or a `runner-hold:<target> until:<clause> -- <reason>` item. The two trees have separate jobs: the landing tree (`./run.sh worktree landing`) babysits the one open PR, takes fix work only while it is open, merges, watches the release and carries a main-only hotfix, and the development tree (the main checkout) always builds, commits and pushes as a backup, and never waits on the landing tree.

The table tunes itself from outcomes, never from annoyance. Every check the hook emits is recorded in `agent/ledgers/effort-outcomes.jsonl` with what followed within 3 stops (work, paperwork, overruled or expired). Near compaction (85% of the auto-compact threshold) the hook asks once per context for the `effort-tuner` sub-agent, handed this context's rows and observations. A threshold changes only through it or through `worklist.py --effort-propose <me> <key> <verdict>@<level> '<evidence citing eo- rows>'`, never by editing `effort.json` by hand. Promotions and demotions both apply with a report line (operator ruling ASKED:2026-12-09T15:40Z, #c08c9cdf), a check in `DEMOTE_EXEMPT` (`.claude/hooks/stop/wl_effort_tune.py`) is never demoted, and the FLOOR is never tuned (agent/plans/PLAN-stop-hook-effort-tuning.md).

## 7. Messages to the operator name work in plain words

The operator reads a message without the plan open, so every piece of work in it is named by what it does: "the team isolation recovery code", "the docs heading check". An internal label (a plan box code, a lease number, a writer letter, an item id, a round id) may follow that name in parentheses, and only when the operator needs it to act or look it up: "the docs heading check (D3) landed". A bare label is never the subject of a sentence. Commands and paths stay in backticks. The Stop hook's `plain-words` check (`.claude/hooks/stop/wl_plainwords.py`) refuses a final message that breaks this and asks for a rewrite (operator ruling ASKED:2026-12-04T14:1xZ).
