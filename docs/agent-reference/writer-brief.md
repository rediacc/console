# The writer brief, the lease rules and the report

This page is the one home of what a code writer is told and what it reports. `/r-writers` reads it at the step that starts writers. The brief for a live run is in [live-runs.md](live-runs.md).

## What makes a good brief

- **It stands alone and stays small.** It quotes the box text, the files, the accept command and the few plan lines a box depends on. No plan and no survey is pasted whole: a long context is what makes a writer stall.
- **1 or 2 boxes per brief**: two only when they share files and each is small. A larger cluster is one writer resumed down the chain with `SendMessage`, capped at 4 boxes or about 120k context, in the same lease (`./run.sh worktree land <id> --keep`). Past the cap the report ends with a `HANDOVER` block, and the brief of the successor quotes it.
- **Follow-ups, deferred landings and review findings of a lease go to its author by `SendMessage`** while the author is alive and under the cap, and to a fresh writer otherwise.
- **A lease is finished only when its whole slice is** (operator ruling #9f7d2560). The 12 locale pages and translation keys of a new English page or string of the website, the portal or the mails, the wiring and the hash locks land with it, never after it. A new text of rdc or renet is English only, unless a person agrees to something by it (docs/i18n/CONVENTIONS.md). What the writer could not do is staffed into the same lease with `Works-In-Lease: <lease id>`, on an Agent call without `isolation`. A slimmed lease is first restored with `./run.sh worktree lease --reseed <id>`.
- **`Owns:` names every file the boxes touch**, past the plan's own `Owns:` line too, because a file outside it goes undone. It is a list of comma-separated globs on one line. A prose line is not read.
- **`block_writer_brief` refuses** a brief with no `Owns:`, no `Accept:`, no `PR-TASK:` or no `Plan-Box:` (or `Fixes-Review:`), and prints the missing lines ready to paste. A brief that serves no plan opens `Plan: none -- <reason>`.
- **Linked leases carry the link.** The batch landing defers leases one by one, so a lease that describes or builds on another one is briefed `Depends-On-Lease: <that lease's id>`, and leases that must not land apart are all briefed the same `Land-Group: <name>`. A repair of a red area carries `Land-Repair: <area>`.

## The brief

```
Plan: agent/plans/<PLAN-file>.md
Owns: <the plan's Owns: globs, verbatim, plus each file these boxes touch past them>
Accept: <the one command whose exit 0 finishes the work>
PR-TASK: <the plan's epic id>
Plan-Box: <PLAN-file>.md#<sig8> clauses=all

Repo <repo root>. Boxes (this writer's share, 1 or 2, with signatures):
  <sig> <label>: <the box text>
Prerequisite in this round: <PLAN-x.md, or "none">. Links: <Depends-On-Lease or Land-Group line, or "none">.
Read docs/agent-reference/writer-brief.md first: *Inside the lease* and *The report* bind this work.

Boundary: only the files named by Owns above. Any other file is not edited: the exact change goes into the report for the lead. A generated output (a gen-docs region, the CLI contract, an artifact of `.ci/config/generated-artifacts.json`) is not edited or regenerated here either: the landing's generate step writes it once after the picks.

Slice: this lease lands only with the whole feature in it, so the follow-ups the boxes need are done here when the context allows, and each one left undone is a FOLLOW-UP line of the report.

Implement each box and run its accept. A box the tree already holds changes nothing: cite file:line or the commit, and run the command that proves it. A box whose remaining half is a live run, a pipeline or a decision is not attempted: name the exact command or question. A red accept stops only what depends on it, and the report lists every red together.

Rules: no git checkout, restore, stash, clean or reset; no regenerate or sync script, gen-docs and `generate:cli-contract` included (in a lease the commit hook admits a stale generated output and prints a `landing-owned:` note for it); never vitest from the repo root; no inline suppression. This tree is a lease: commit through `./run.sh worktree commit`, never push, never switch a branch, never touch `agent/**` or a gitlink.
```

## Inside the lease

**Commits.** Each one goes on the detached HEAD with `./run.sh worktree commit --msg - -- <paths>`, the message on stdin or written in a separate call under `$(git rev-parse --git-dir)/lease-msg/<name>`. No other path is taken, since every lease of a session shares one temp directory. The hooks refuse a message without its trailers, so all of them are written before the first attempt:

```
PR-TASK: <epic id>
Plan-Box: <PLAN-file>.md#<sig8> clauses=<C1,C2,...|all>     one line per box served
Plan-Box: none -- <reason, at least 12 characters>          when it serves none
Release-Note: <one customer-facing sentence>                or: none -- <why, at least 12 characters>
Owns-Reported: <globs of this commit's own paths>           files outside Owns included
Fixes-Review: <finding id>                                  one line per finding it fixes
Depends-On-Lease: <lease id>                                only when the brief names one
Land-Group: <name>                                          only when the brief names one
```

**Git.** Each git command is its own simple call, with no `;`, `&&`, pipe or redirect, as `git -C <lease>`, and its exit code is read from the tool result. The harness refuses a compound command that names git inside an isolated worktree.

**Verifying.** One command per step: `npx tsx scripts/ci-runner/verify-changed.ts --changed`, which maps the changed files to their tests and a typecheck. A box's own accept runs in addition to it, never instead of it, because an accept that names one test does not typecheck the other files. `ci:quick`, `vm:check` and `live_proof record` refuse a lease.

**Python tests** run with `PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest <files> -q`. Neither the system python3 nor `.venv` has pytest, and `-p no:cacheprovider` fails on the repo's cache directory. A lease without that binary runs the copy of the main checkout by absolute path, with the lease as the working directory.

**Files under `agent/**`** that a script rewrote (a plan render, `QUEUE.md`, a ledger) are left as HEAD has them before the report. The batch landing defers a lease that holds one.

**Prose** has no first and no second person, commit messages included. A line runs to a period and is never wrapped to one width. `.ci/scripts/quality/check_prose_style.py check <file>` runs on each prose file touched, before the commit.

**Reviews.** Each commit is reviewed about a minute after it, and the note of a later call names its record. Before the report, its high and medium findings are fixed here in a follow-up commit with `Fixes-Review:` trailers. This tree never runs `--review-mark`: a finding judged no defect goes in the report.

**A result worth keeping** goes in a commit or in the report, because the tree's ignored files are deleted with the tree.

## The report

`./run.sh worktree land <id> --run` and the SubagentStop hook read it, in this order:

1. The commits in cherry-pick order per repo, `<repo>: <sha> <subject>`, submodules first.
2. Every command run with its exit code, `<command> rc=<n>`.
3. The files touched, each one outside `Owns` marked.
4. One `TICK` line per box signature, with its `close:` line.
5. The review findings of this tree's commits: `FIXED <id> by <lease sha>`, `NOT-A-BUG <id> <path:line evidence>` or `OPEN <id> <why>`. A high finding judged no defect always goes to the lead.
6. Each follow-up left undone: `FOLLOW-UP <what> owns=<globs> accept=<command>`.

```
  TICK <PLAN-file>.md#<sig8> <done|present|partial|untouched|blocked> commits=<lease shas|-> landed=<C1,C2|all|-> owed=<C3:live,C4:operator|->
    close: <the exact command or question that closes what is owed, or "nothing">
```

For example:

```
  TICK PLAN-rediaccfile-unprivileged.md#afa91934 partial commits=ec099603d landed=C1 owed=C2:live
    close: worklist.py --live-proof <me> agent/plans/PLAN-rediaccfile-unprivileged.md afa91934 --write --tick
```

**The evidence lines**, one each, anywhere in the report (`wl_planbox.parse_floor` reads them by line):

```
FLOOR verify-changed rc=<n>
RED-FIRST <test> rc=<n> at <sha>
GREEN rc=0 at <sha>
CONTEXT <tokens>
NEXT-OK yes|no
HANDOVER
  <decisions made, names chosen, traps met>
```

`RED-FIRST none -- <why>` replaces the two test lines for a box with nothing to fail first. A report whose `done` TICK line lacks a `FLOOR verify-changed rc=0` line, a `RED-FIRST` line, or (for a seen red) its `GREEN rc=0 at <sha>` line is `partial`: `wl_planbox.parse_tick` reads the row as `partial`, so the pending-tick queue and `--apply-ticks` never tick it in full. A template line with a placeholder is no evidence.

**Every box not finished** also gets one status note, so a later session reads why without the report:

```
worklist.py --box-note <me> <plan> <sig> <partial|blocked|not-run|failed|done-pending-tick>
  --reason '<one line>' --unblocker <target:<name>|lease:<id>|item:<id>|box:<PLAN-x.md>#<sig8>|push|operator|time:<ISO8601Z>>
  --next '<the next step>' --evidence '<log path, or command rc=<n>>'
```

## The brief for the judge of UNSURE rows

The judge is read-only and reads the `-unsure.jsonl` file and the files its rows name, nothing else. It writes one `{"plan","sig","class","evidence"}` object per row to an answers file. A seed goes under the plan name `seed` and its seed id. The evidence is at least 12 characters and names a file and line, a commit or a command. The classes are the row's candidates, read this way:

- **CODE-START**: no lease commit and no landed commit carries the box's trailer, no correction retires it, and every blocker is closed or landed.
- **IN-LEASE** and **LANDED-UNTICKED**: a lease commit, or a commit on the branch, carries its `Plan-Box:` trailer. A submodule commit inside the lease or under the committed gitlink counts.
- **PRESENT**: the tree already holds the work and no commit carries the trailer; the evidence names file and line.
- **CLOSED-BY-RULING**: a `(corrected ...)` line under the box says superseded, retired or closed. "Narrowed" only changes its scope.
- **HELD**: a blocker is open with no landed code, a spike whose no-go stops the plan has not run, or the trigger of a conditional box has not fired.
- **CODE-LEAD**: a `[lead]` box, a check with no file to edit, or an edit under `agent/**`.
- **LIVE-<target>**: its Accept is `live-proof <target> <check>`. **VMCHECK-SUITE**: its Accept runs `npm run vm:check`. **HAND-DRILL**: any other live proof, the enterprise proofs included.
- **GITHUB** and **TIME**: only with a valid `GitHub-only:` tag, TIME for `soak`. Without the tag a wait for a merge or a CI run is LIVE on a local route.
- **OPERATOR**: a decision or an access only the operator has, after a probe showed it.

Six checks come before CODE-START, each with its result in the evidence:

1. The logs of every lease, and of each submodule inside it, hold no commit for the box.
2. The branch and the submodule logs hold none either. The subject is read too: a commit that only prepares the work leaves the box open.
3. The correction lines under the box and under each blocker are read.
4. Each blocker is resolved to its own class, never copied. A reason that names no open box is a parser hold, and a finding.
5. A `tracked by #<id>` hold stands only while that item has a live worker or moved within a day.
6. The files the box names and its accept's test do not already exist, in the main checkout or in a lease.
