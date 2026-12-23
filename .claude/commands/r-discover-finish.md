---
description: Close a discovery session opened with /r-discover-start and turn its record into committed plan work. Offers the final review rounds, runs /r-intake on the discovery folder with the lessons of earlier runs built in (box ids the dependency parser can reference, box-level edges with no-dep headers, LP boxes with real live check ids, writer briefs with the four header lines, the record copied byte-for-byte under package/, overlaps asked and recorded, superseded boxes as lead boxes), commits by path through the commit-policy hooks, reports to the main session, and points at /r-writers. Starts no writer of code.
argument-hint: "<topic slug>"
allowed-tools: Bash(date:*), Bash(git branch --show-current), Bash(git rev-parse:*), Bash(git add -- :*), Bash(git add -N -- :*), Bash(git commit -F :*), Bash(ls:*), Bash(grep:*), Bash(wc:*), Bash(mktemp:*), Bash(python3 .claude/hooks/stop/worklist.py:*), Bash(.claude/hooks/stop/worklist.py:*), Bash(npm run check\:ci-:*), Bash(npx tsx scripts/gates/check-tracked-credentials.ts:*), Bash(jq -r :*), Bash(.ci/scripts/quality/shape_cluster_diff.py:*), Bash(git diff --cached --stat:*), Bash(git diff -- agent/worklist/epics.jsonl), Bash(git show HEAD\:agent/plans/QUEUE.md)
---

## Finish, gathered

- UTC now: !`date -u +%Y-%m-%dT%H:%MZ`
- Branch: !`git branch --show-current`
- HEAD: !`git rev-parse --short HEAD`
- Discovery folder: `/home/developer/rag-probe/discovery/$ARGUMENTS/`
- Live check ids: !`jq -r '.tiers.live.checks | if type=="object" then keys else map(.id) end | join(", ")' .ci/config/proof-tiers.json`

The posture of /r-discover-start still holds: this session plans, the main session drains, and Stop-hook pushes to finish existing plans are answered in one line and left to the main session.

## 1. Close the discovery

1. Read `DECISIONS.md` whole. Every `-pending` line is either answered or turned into a standing default the operator saw (`D1`, `D2`, ... "standing unless vetoed").
2. If no review round ran yet, offer one (section 5 of /r-discover-start). Fold its record corrections into `DECISIONS.md` before planning.
3. Settle the last open questions in one or two batches, recorded with their ASKED minutes.

## 2. Run /r-intake on the folder

Invoke the `intake` skill with the brief path and the discovery folder (DECISIONS.md rulings are binding operator answers). Inside /r-intake, these lessons apply:

- **The split** comes from one `Plan` agent on Fable. A `Plan` agent is read-only and cannot write files; extract its final message from the task output file with a short script (the last assistant text) into `<folder>/NN-program-split.md`, rather than re-typing it.
- **The overlap sweep** (an `Explore` agent) returns one row per overlapping live plan with extend, depend or supersede. Ask the operator about each real overlap (batched, plain words, a recommended option) and record the answers as intake rulings `I1`, `I2`, ... in `DECISIONS.md`.
- **Dependency mechanics** (`.claude/hooks/stop/wl_plandeps.py`):
  - A header `Depends-On:` orders the queue, makes `--promote` pull unfinished prerequisite plans into Promoted, and puts them in the PR's plan set, so the merge waits for them. A box's own `Depends on:` clause only gates leasing and ticking that box.
  - Default for a program: every header reads `Depends-On: no-dep -- <reason>`, and every edge sits on a box, naming exact boxes (`PLAN-x.md#ID`), including boxes in external plans. Check that each external plan is already in Promoted.
  - Box ids must match `^[A-Z][A-Za-z]{0,3}\d`, with NO hyphen; `FS-VM` cannot be referenced, so the lead writes `FSV1`. Live-proof boxes are named `LP-<target>` as the live-proof gate requires; they are never named in an edge.
  - A `Depends on:` clause is a comma list ending in a period. The parser stops at the first `;` or `(`, so labels go after the period.
- **Headers**: Status, Owner, First-Seen and Depends-On within the first 10 lines; Priority, Concurrency, Owns and Live-Proof within the first 12. `Live-Proof:` uses the comma form (`hostinger, bench`), each target with an `LP-<target>` box and an `Accept: live-proof <target> <check-id>` line, using a check id from the gathered list. Renet code proves on hostinger (`renet-live`); account and shared code on bench (`account-smoke`); www pages need bench (`www-smoke`); a `none` needs a cited ruling, and the pre-edit guard refuses one without.
- **Writer briefs** for the plan writers start with four lines, or the pre-agent guard refuses the spawn:
  - `Owns: <the plan files>`;
  - `Accept: <one command, for example the --plan-boxes listing of each file>`;
  - `PR-TASK: <epic id>`;
  - `Plan-Box: none -- new plan files written for /r-intake`.

  Group the plans by wave, one writer per file-disjoint group, plus one writer for the program folder documents. Writers verify every npm script, path and external box id they cite.
- **The record under package/**: copy the brief and the whole discovery record into `agent/programs/<slug>/package/`. The prose gate exempts that folder, so the record stays byte-for-byte. Then run the secret scan: `git add -N -- agent/programs/<slug>/package/` and `npx tsx scripts/gates/check-tracked-credentials.ts`. Only findings naming the package matter. Report findings in other files to their owners.
- **Superseded and handed-over boxes** in other plans are not edited by this run. Each becomes a `[lead]` box in the new plan that adds a correction line in the other plan and files a worklist item for its owner.
- **Spot-check** every writer report against the files: header windows, box ids parse (`worklist.py --plan-boxes`), cited lines re-read, and claims that contradict the record checked in code before they are accepted.

## 3. Register, promote, commit

Each command finishes and has its exit code read before the next starts:

1. `worklist.py --epic <me> new "<program title>"`, then commit the epic ledger on its own before anything cites it: `git diff -- agent/worklist/epics.jsonl` first. A pathspec commit takes the whole working file, so when another session's uncommitted rows are present, ask that session to commit them first, or include them only when they are finished rows already cited by committed commits, and say so in the message. Commit it with a message file written in its own call (subject `chore(worklist): epic <id> for the <slug> program`, a body line naming whose rows it carries, and the trailers `PR-TASK: <epic>` and `Plan-Box: none -- epic ledger row`), then `git commit -F <file> -- agent/worklist/epics.jsonl`. The epic ledger is never part of the plan commit in step 7.
2. `worklist.py --plan-new <me> agent/plans/PLAN-<x>.md --write`, once per plan; plans can register as each writer finishes.
3. `npm run check:ci-plan-boxes -- --update`, then `npm run check:ci-plan-record -- --update`.
4. `npm run check:ci-prose-style`. Read the findings for the new paths, not only the exit code.
5. `worklist.py --promote <me> agent/plans/PLAN-<x>.md "operator ruling ASKED:<minute>Z, <program>, <rulings>; wave order"`, once per plan, in wave order.
6. Write the commit message to a file in its OWN call. A guard refuses a commit whose `-F` file is written in the same command. The message keeps one paragraph per line, with no hard wrap. It carries:
   - the verification lines with exit codes;
   - a structure proof for a commit over 20 files: `.ci/scripts/quality/shape_cluster_diff.py --rev HEAD <modified record files>`, quoting its output, and noting that the rest are new files. Append-only ledgers cannot be named to that script; state their insertion count from `git diff --cached --stat`;
   - the trailers `Release-Note: none -- plan and program documents only` (a `none` needs a reason of at least 12 characters), `PR-TASK: <epic>` and `Plan-Box: none -- new plans written by /r-intake`.
7. In ONE call: `npm run check:ci-plan-record -- --rendered-only --update`, then `git add -- agent/plans/QUEUE.md agent/INDEX.md .ci/config/plan-boxes.json`, then `git commit -F <file> -- <plan files> agent/programs/<slug>/ .ci/config/plan-boxes.json agent/INDEX.md agent/plans/QUEUE.md` (no epic ledger here; step 1 committed it). The Stop hook re-renders QUEUE.md on every stop, so the render and the commit belong together. Read the commit's full output: a refusal starts with `commit-policy:`.
8. If the commit-policy hook says the plan renders are stale even after regenerating, compare the committed and working progress blocks: `git show HEAD:agent/plans/QUEUE.md` against the file, between the `queue:progress` markers. A line present only in the working tree comes from an input outside the declared plan-renders inputs, usually another session's uncommitted ledger. Ask that session to commit its ledger, track the blocked commit with `worklist.py --add`, and retry after it lands. Never commit another session's ledger rows that are still in flux. A second cause exists: the policy renders in a `git checkout-index` export with no `.git`, where git-history lines (the pace line reads "no box ledger history that old") differ from a working-tree render. When the committed and working blocks differ only in such lines, render in an export of the index: `git ls-files -- agent/plans agent/ledgers agent/worklist agent/INDEX.md agent/programs .claude .ci package.json | grep -v '^agent/reviews' | git checkout-index --prefix=/tmp/<slug>-export/ --stdin`, run `python3 .ci/scripts/quality/check_plan_record.py --rendered-only --update` inside that folder, copy its `agent/plans/QUEUE.md` and `agent/INDEX.md` back, then stage and commit in one call.
9. After the commit lands, tick this session's report-derived items with `commit:<sha>`.

## 4. Report and hand over

- Send the main session one `SendMessage`: the program, its plans in promotion order, the external boxes its edges name, the coordination `[lead]` boxes waiting on other owners, and any defect found in their areas.
- Report to the operator, on one screen:
  - the shape and why;
  - files and commit sha;
  - each overlap and its ruling;
  - questions answered and defaults standing;
  - claims that did not hold;
  - every command with its exit code.
- Point at `/r-writers`, which the main session runs to staff the queued boxes. Rewrite this session's STATE.md, with `## Big pieces` naming the new plans.
