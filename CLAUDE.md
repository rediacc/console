# Rediacc Console Monorepo

## Worktree Warning

**CRITICAL: This repo uses git worktrees.** The working directory (from `pwd`) is the ONLY correct project root. NEVER use paths from other CLAUDE.md files that may appear in the system context — those belong to the main worktree and are a different checkout. All commands (`./run.sh`, `npx tsx`, file paths) MUST use the current working directory, not `/home/muhammed/monorepo/console/`.

**A second tree comes from a lease, never from `git worktree add` or a clone.** `git worktree add` is hook-blocked from the assistant's own Bash tool (`.claude/rediacc_hooks/guards/block_worktree_add.py`, chain `pre-bash`), and so are `git worktree remove|move|prune|lock|unlock` on a lease tree and a clone of this origin or of a submodule's, wherever it lands (`block_origin_clone.py`). The one tree an agent may hold is a lease: `./run.sh worktree lease` makes a detached, locked tree under `.claude/worktrees/<id>` at the live branch's tip, submodules at their gitlinks and dependencies seeded, and prints its path as the last stdout line. `/r-writers` gives a writer one when its plan or box needs its own tree. Uncommitted work in the main checkout is not in a lease. Four kinds of tree exist, and a session names which one it stands in. The development tree is the main checkout, holds the development `MMDD-N` branch, and is where building, committing and backup pushes happen. The landing tree is a static worktree named `landing` at the sibling path `/home/developer/console-landing` (outside `.claude/worktrees/`, not a lease) that holds the open PR's `MMDD-N` branch for babysit, CI fixes and `/r-land`; agents create or reuse it only through `./run.sh worktree landing`, and typed `git worktree add` stays blocked. The proof tree is a detached sibling at `/home/developer/console-proof`, frozen at one snapshot of the development line, where live proofs run (`./run.sh worktree proof`). The lease trees are the detached, locked trees under `.claude/worktrees/<id>` that writers commit in. The first tool call of a session, and of every context after a compaction, prints a tree map naming each of them (`./run.sh worktree landing --status` prints the same map on demand). Any other real second checkout is still the operator's own `!` command.

**A lease is a boundary.** A writer in one commits on the detached HEAD with the usual pathspec form, a `PR-TASK:` trailer and one `Plan-Box: <PLAN-file>.md#<sig8> clauses=<ids|all>` trailer per box served (or `Plan-Box: none -- <reason>`; the lease `commit-msg` hook and `land` refuse a commit without one), and never pushes, opens a PR, switches or creates a branch, cherry-picks, rebases, or commits a gitlink or `agent/**` (`block_lease_boundary.py`). `ci:quick`, `vm:check` and `live_proof record` refuse a lease; `npm run ci -- --narrow` and named tests run there. A writer commits through `./run.sh worktree commit --msg <file> -- <paths>`, which runs every hook, and `python3 .claude/hooks/stop/worklist.py --plan-boxes <plan>` prints each open box's ready `Plan-Box:` trailer. The lead spot-checks the report, then lands it with `./run.sh worktree land <id> --all --me <me>`: the picks (`git cherry-pick -x` per commit, submodules first, then the gitlink commit) with the land resolvers and the migration renumbering, the generated outputs, each served box's accept commands, the ticks, the review commit and the lease's gc, one `step <name> rc=<n>` line each, stopping at the first red step; the check step runs every command and names all reds together. `./run.sh worktree land <id>` alone is the dry reading: it prints the picks and the resolver classes and changes nothing, and `--ticks` prints each box's progress rows and its ready `--plan-tick` line (`--run` writes and runs them). A lease cut on a moved gitlink is refused with both shas and the ready gitlink commit, and `./run.sh worktree refresh <id>` moves a lease onto the live tip (`--resolve` leaves a conflicted rebase stopped in the lease tree for a hand resolution and a second run continues it, `--abort` puts it back). A batch landing (`land --batch`) defers a lease whose picks conflict, rolls back only its own `-x` commits, lands and ticks the rest, and exits 1 with "N landed, M deferred"; an empty pick is skipped as superseded. `./run.sh worktree leases` lists every lease with its unlanded count, `./run.sh worktree gc` lists the trees safe to remove and `gc --write` removes them. Only GC removes a lease, and it keeps any tree holding an unlanded commit or a dirty path. The Stop hook follows this session's leases and blocks on an unlanded one.

**Settled default (2026-09-16): do not ask which checkout new work should happen in, or whether a writer gets a lease.** Continue in whatever checkout the session is already in, and give a writer a lease when its plan or box needs its own tree. Babysit, CI fixes and `/r-land` run in the landing tree (`./run.sh worktree landing`), development in the main checkout. `.claude/rediacc_hooks/guards/block_settled_questions.py` (chain `pre-ask`) refuses a worktree/branch-routing question the same way it refuses a commit-permission question; if the genuine cross-session collision risk needs raising, park it as a worklist `[?]` naming the conflict, with a DEFAULT of "continue here", rather than blocking the turn on a question.

## Session Defaults

Standing rules for every task, in this repo and its submodules. The operator should never have to restate them.

### 1. Verified work is committed as it lands, on the one branch

Verified work is committed right away, in small reviewable commits on the single current branch, so uncommitted work never piles up into a mountain nobody can review (operator ruling 2026-09-25; the commit-policy plan under agent/plans).

- **A verified unit** serves one stated purpose inside one epic (one `PR-TASK:` id), has had its acceptance check run with the exit code read (a named test, gate or command at `rc=0`, or the lead's spot-check of a writer's output, rule 4), and touches only paths this session owns: its own edits and the file lists its writers reported. Other sessions' uncommitted paths are theirs, and are never committed by inference.
- **Cadence.** The unit is committed as soon as it is verified, before the next one starts. A worklist item is committed first, then ticked with `commit:<sha>`. In the main checkout a writer does not commit: the lead commits each writer's spot-checked output as the report is accepted. A writer in a lease commits on its detached HEAD and never pushes, and the lead lands those commits with `./run.sh worktree land <id> --all --me <me>` (`git cherry-pick -x` per commit), so the sha a box ticks with is the landed one. Review records of an authorized commit (`agent/reviews/<branch>/`) ride the same branch: `worklist.py --review-commit <me>` commits them, and a push waits until they are committed. A unit above 20 files needs a proof line anyway (`block_unproven_bulk_transform`), which is the signal to split it. A unit's acceptance is a named test or `npm run ci -- --narrow`, never the full gate run: the full `ci:quick` run, with `vm:check` added only when the push range touches the VM trigger paths, runs once per batch, after the STATE commits and right before the push. A commit confined to `.ci/policy/record-paths.json` (reviews, worklists, ledgers, and the plan files with their ticks) advances the receipt by re-running only its readers; any other commit, a STATE.md one included, voids it.
- **Commit form.** `git add -- <new paths>`, then `git commit -F <msg> -- <paths>` (the pathspec form `block_pathspecless_git_commit` enforces). Conventional Commits subject, the verification commands and their exit codes in the body, a `PR-TASK: <id>` trailer, no Co-Authored-By line, no amending: a mistake gets a new fix commit.
- **Pushing is separate from committing.** Pushes are backups and CI triggers, never one per commit: <!-- scope: pr.push-cadence -->at an epic milestone, at least every 2 hours of committed work, and before a stop that leaves unpushed commits.<!-- /scope --> The hooks and the two-tree loop decide push timing, so it is never asked: the development tree pushes as a backup to the branch of its one draft PR, where GitHub CI runs on every push, and promote flips that draft ready as the next PR once the release is green. Each push still needs a `ci:quick` receipt (`block_unverified_push`), and a push of the development branch carried by an open draft PR needs nothing more, so GitHub CI runs on the draft after every push (operator ruling ASKED:2026-12-05). Any other push whose range touches the VM trigger paths (`.ci/config/proof-tiers.json`: the deployed renet code, the `private/account` served code, and the CLI remote paths with the drill harness) needs a VERIFIED `npm run vm:check -- --changed` receipt covering each side it touches (`block_vm_unverified_push`), escaped only by `VM_CHECK_PUSH_REASON='<kind>: <why> ASKED:<YYYY-MM-DDTHH:MM>Z'` naming an operator answer, and the ready flip (`block_premature_ready`) and the merge (`block_admin_merge`) require that receipt for the PR head on every side the PR touches.
- **One branch, one PR, and no agent path to a second.** <!-- scope: pr.one-branch-one-pr -->Each repository (the console and each submodule under `private/`) holds exactly one live `MMDD-N` branch per tree: the PR branch in the landing tree, the development branch in the main checkout. The PR branch is the head of the one open PR, and the development branch may hold one draft PR beside it. `block_second_branch` refuses every spelling of a third branch (`checkout -b`, `switch -c`, `branch <new>`, a push to a new remote name, `gh pr create --head <other>`) and either branch in the wrong tree, and `block_second_open_pr` refuses a second PR, admitting exactly that one draft. After the PR branch merges, the draft is flipped ready, the development branch rebases onto main with `--git rebase-proof` and becomes the next PR branch.<!-- /scope --> A second branch or PR is the operator's own `!` command; there is nothing to ask for.
- **`main` moves through the PR merge, takes a commit only as a hotfix, and admits one direct push.** `/r-land` is AI-invokable (operator ruling 2026-10-02), and <!-- scope: pr.merge-condition -->`main` moves by `gh pr merge <n> --rebase --auto` once no plan group it lights or reopens has an open box (or the PR carries the `operational-reason` label, which admits the merge with that group open, its reason a row of `agent/ledgers/operational-reasons.jsonl`), CI Complete is SUCCESS on the head, and `wl_review.py --check` and `check:ci-review-resolutions` exit 0.
Review Complete is a required check again (operator ruling 2026-10-03): the PR review's summary is answered with `wl_prreview.py` before a fix is pushed, a failed review run is investigated and fixed, and only an LLM outage is excused, so a timeout never lets a PR merge.<!-- /scope -->
<!-- scope: pr.ff-fallback -->The one direct push an agent may make is the fast-forward fallback for a PR GitHub cannot rebase, `git push origin <live branch>:main`: `block_push_to_protected_branch` admits it only as that single refspec with no force, delete or tag flag, on the live branch's pushed tip, which must be the open PR's head with `origin/main` as its ancestor, CI Complete SUCCESS on it read through `ci-trace.py`, and the plan gate holding at that commit, or the `operational-reason` label on the PR (`.claude/commands/r-land.md` step 3).<!-- /scope -->
The same fast-forward is admitted for a submodule PR GitHub cannot rebase, `git -C private/<sm> push origin <branch tip>:main`, when that PR is open, CLEAN and free of unresolved threads and the console PR on the same branch is open (operator ruling ASKED:2026-11-22T11:11Z; `.claude/commands/r-land.md` step 1).
`block_commit_on_main` refuses a commit on `main` unless its subject ends in `[hotfix]` and it carries a `Hotfix-Evidence:` trailer (the red main run, or `ASKED:<ISO minute>` when the operator called it a hotfix in this task) and touches at most 5 files; off `main` the tag is refused. A hotfix push is the agent's own when every commit between `origin/main` and local `main` is a `[hotfix]` whose `Hotfix-Evidence:` names a red `main` run and a ci:quick receipt admits the tree: `git push origin main`, nothing forced, deleted or tagged (operator ruling ASKED:2026-12-05, `.claude/rediacc_hooks/git/hotfix_push.py`; the pre-push hook appends a row to `agent/ledgers/hotfix-pushes.jsonl`). The push is the agent's own whenever the evidence is a run id: no operator ask (operator ruling ASKED:2026-12-05, #de5b8b92). An `ASKED:` hotfix is admitted by the predicate only when the pushing guard proves the minute in the session's transcript (`hotfix_push.hotfix_refusal(asked_ok=...)`, not yet wired into the guard and the pre-push hook), and every other push to `main`, with `COMMIT_POLICY_OK` and `--no-verify` above all, stays the operator's `!`, spelled `! COMMIT_POLICY_OK=1 git push origin main`: a bare `! git push origin main` fails on the git-level `pre-push` hook (2026-10-20). The tags, the refused CI skip tokens and the git-level hooks behind them are in [docs/agent-reference/ci-gates.md](docs/agent-reference/ci-gates.md) *Commit policy*.

The commit is the safety net, and the tree still holds work from other sessions and agents:

- Never `git checkout` / `restore` / `stash` / `clean` to undo a mistake of this session's
own making. It deletes uncommitted work, including work belonging to others. Repair forward instead, with a new commit when the mistake is already committed.
- Prefer targeted edits over scripted bulk rewrites. When one must be scripted, re-verify
the WHOLE file afterward, not just the part it aimed at. A find-and-replace scoped wider than intended lands in a neighbouring key, function, or file, and the session's own verification will miss it if it only re-checks the target.

### 2. Findings are part of the deliverable

A session is scoped to one ask, but it walks past real defects on the way. Walking past them silently is the failure this rule exists to prevent.

- **A workaround is a bug report.** Routing around something (a command that prints
nothing, a flag that misbehaves, an error that explains nothing) means a defect has been found. Say so, with the exact command and the exact output. Do not quietly take the long way and leave the bug for the next session to rediscover.
- **A hook or guard that fires wrongly is fixed, not only recorded.** A Stop-hook check, a pre-bash guard or a commit hook that refuses or orders the wrong thing is a defect of this repo, fixed in the turn that meets it: one small edit inline, otherwise a writer in a lease started in the same turn and tracked with `worklist.py --add`, with a control that fails without the fix (operator ruling 2026-12-07). `worklist.py --hint-propose` records only a lesson no code can enforce; it never stands in for a fix.
- **Discovery is always in scope, and so is the fix.** A finding is fixed in the
session that finds it. Filing an issue never closes a finding. Small and local (no new abstraction, no signature change rippling outward): fix it inline immediately and say so. Bigger than that: ask the machinery (`worklist.py --triage <me> <finding...>` answers INLINE, PLAN+SUBAGENT, or OPERATOR-ONLY with the exact next command), have a Plan agent write the design to
`agent/plans/PLAN-<slug>.md` (committed, survives compaction; it moves once at close into `_done/` or `_removed/` and leaves a stub, which `check:ci-plan-folders --move` does in one step, and a plan anything still binds (an open box, an open item citing it, an unfinished dependent) is refused compaction, move and sweep), then implement it THIS session: via a writer sub-agent when the fix's file set is disjoint from the work in hand or the context is heavy (disjoint ownership, max 4, rule 4), inline otherwise. The
fix rides the one branch and its open PR as its own commit (rule 1); there is no second branch to cut for it. The regression-gate cap is the single bounded exception: a capped gate demand becomes a ledger debt in `agent/reggate/<branch>.jsonl` that returns as a worklist item when its branch is no longer the live one or after 12 hours, and `check:ci-reggate-debt` fails while it stays unpaid.
- **A last-resort item has exactly three doors (GitHub issues are retired, `block_issue_create` refuses them):** the fix needs
operator-only powers (secrets, purchases, external accounts, production deploys); the operator explicitly deferred it when asked; or the target is outside this session's write access. "It is big" is not a door. Any last-resort item (a `[?]` worklist item or an operator ask) must carry the evidence (exact command, exact output) and a ready-to-run brief a future session can execute without rediscovery, and its worklist item
closes only with the door named in the tick evidence (`door:operator-only`, `door:operator-deferred`, or `door:no-write-access`).
- **Unblocking and cross-boundary fixes: do the minimum, then say so loudly.** A gate or
lint rule blocking the task, or a defect in another package or submodule, still gets fixed. Make the smallest change that works and flag it in the summary as something the operator did not ask for, rather than burying it in the diff. Never suppress a gate to get past it (see the BLOCKER convention).
- **Sweep the class, not the instance.** Before calling a bug fixed, grep for its
siblings. One bad call site usually has several.
- **Speed up the bottleneck, in parallel.** When one shared dependency (ci:quick,
vm:check, the release gates, a receipt, a flaky guard) gates every unit of work, its slowness is the session's real cost, paid on every commit and push. Measure it (runs times wall time) and treat the speed-up as first-class work, never a later plan.
The speed-up runs beside urgent work, never behind it and never in front of it: writers in leases, one per file-disjoint group, started in one message as soon as the bottleneck shows, while a production fix keeps its own path. Speed never costs correctness: every gate or guard change, a loosening above all (flapping-key tolerance, a record-only predicate), lands with a control that fails without it, and no suppression gets past a gate.
A gate that costs a second full rerun for a reason unrelated to the change (a flap, a race, a record-only commit judged as full) is a finding at once, staffed by a writer in the same round. A gate loop that holds a production fix for over an hour is the agent's call, with no operator ask: a main hotfix goes out through the hotfix path (`git push origin main`, admitted by `git/hotfix_push.py`), anything else cycles again.
The landing and proof tools are the one exception to the lease route (operator ruling 2026-12-22): the lead fixes and speeds them up directly in the main checkout as soon as a defect or slowness shows, so the gain never waits behind another landing round, and a sub-agent takes such a fix only when there is no way around it.
The exception covers these files and their own tests, and nothing else: `.ci/rediacc_ci/dev/land_*.py`, `worktree_land_run.py`, `proof_cycle.py`, `proof_auto.py` and `worktree_proof.py` beside them, `.ci/rediacc_ci/proof/protected.py`, `.ci/config/land-resolvers.json`, `scripts/dev/land_queue_stats.py`, `scripts/dev/proof_stats.py` and `.claude/commands/r-proof.md`. `scripts/ci-runner/**` and the rest of `.ci/rediacc_ci/proof/**` serve every check, deploy and guard, so a change there takes the normal route.
Four limits hold. Every test of the changed tool passes before the commit, the new red-first one included (2026-12-22: 40 seconds for landing and 2 minutes for proof on a quiet machine, 3 and 6 minutes on a busy one). One change goes in at a time, and a speed-up carries its number before and after in the commit message. The commit lands between two land batches, or while a running batch has not printed `step phase picks`. The next batch or proof cycle is watched, and when it breaks or gets slower, that is fixed before any other change.
Evidence, 2026-11-28: about 15 ci:quick runs of 10 to 25 minutes held a 10-line production fix for hours, record-only commits forced the whole lane (worklist #54564bd2), and the wall-clock slow-test ratchet flapped run to run (K4, c7371be66c). [agent/plans/PLAN-ciquick-gate-contract.md](agent/plans/PLAN-ciquick-gate-contract.md) carries the fixes.
- **Ask for the big-bang, not for permission to patch one thing.** The operator prefers
ONE comprehensive change over a trickle of small ones, and will usually say yes. So when findings cluster, do not ask about them one at a time and do not propose the minimal patch: put the whole cluster into a single plan (root cause, siblings, tests, regenerated artifacts, submodules included) and ask to run it. Ask as soon as the cluster is visible, not after the session has been
spent working around it. The ask decides PACKAGING (one comprehensive change versus riding the current PR), never WHETHER the findings get fixed: park the ask as a [?] whose DEFAULT is "fix the cluster this session", and keep working anything that is safe under either packaging while it waits.
- **A design or security question reaches the operator only after a Fable consultant has worked it** (operator rulings 2026-12-17 and 2026-12-20). Before an `AskUserQuestion` whose options change architecture, product behaviour or security posture, the question goes with its cited code and plans to a read-only consultant (a `Plan` agent on `model: fable`, `opus` where fable is not offered), and the ask then carries the consultant's ranked options and recommendation and says they came from it. One consultant per topic: a follow-up on the same topic goes to that consultant by `SendMessage`, and a new topic gets its own, never another topic's. A question the consultant finds already settled by an earlier `ASKED:` ruling is not asked. Packaging, scheduling and plain permission questions skip the consultant.
- **Clean break, no compatibility theater.** There is one operator and no external
consumers. Fix the root cause; do not add migration commands, deprecation windows, fallbacks, or dual code paths to preserve behavior nobody depends on.
- **Once a big-bang is approved, do not descope it unilaterally.** Fan out subagents if it
is large (rule 4). Never quietly downgrade a piece to a stub, a TODO, or a "follow-up issue". If something genuinely cannot be done, say which piece and why, out loud.
- **Track findings in the worklist, not in memory.** The Stop hook
(`.claude/hooks/stop/worklist.py`) works many plans at once (operator ruling #48709b8c, 2026-12-05): it blocks on the live plan set <!-- scope: pr.plan-set -->(the PR's `Plan:` plans, every `## Promoted` plan in `agent/plans/QUEUE.md` with an open box, and their unfinished prerequisites)<!-- /scope -->, that PR's CI and reviews, the items under that set's epics, and the loop's own duties (STATE.md, dead watches and leases, unread reports, raised findings, hook integrity, expired DEFAULTs). The PR carries whatever has landed, and its merge waits on the plan groups it lights or reopens (`plan_gate.plan_merge_refusal`). Every other open item and plan is one queued line, and after a merge the hook holds the turn until the next branch and its PR exist. <!-- scope: pr.epic-carries-plan -->An epic carries its plan (`worklist.py --epic <me> new --plan <rel> <title>`), so an item blocks only once it is attached to a live plan's epic.<!-- /scope --> A plan's `Depends-On:` reaches the items too: `--lease`, `--tick` and `--plan-tick` refuse an item whose plan still waits on an unfinished prerequisite, unless the evidence carries `DEPS-WAIVED: <reason>`. <!-- scope: pr.queued-plan-start -->A plan outside `## Promoted` starts once it is promoted there, beside the plans already in flight<!-- /scope -->, and the hook's switches (<!-- scope: pr.queue-switches -->`effort`, `vm_legs`<!-- /scope -->) live in `agent/plans/QUEUE.md` `## Settings`, set with `worklist.py --queue-set <me> effort=<level>` (`vm_legs=local|compare|github` picks where the VM legs of a proof run). Three levels exist: `on` resolves the rest through `.claude/config/effort.json`, which names every check that blocks; `proof` lets owed proof runs start by themselves and asks for the hand-run checks of open plan steps (`/r-drill`, operator order 2026-12-23) but for no writer, survey or backlog work, so only the FLOOR blocks (operator ruling ASKED:2026-12-22T09:54Z); and `off` is set only by `/r-pause` and, for the length of a sprint, by `/r-sprint` (`effort=off -- pause: <why>`; operator order ASKED:2026-12-24T08:43Z), which also writes a marker, and the Stop hook then exits at once and runs no check. At `on` the FLOOR check `ready-unstaffed` blocks until ready work with no writer or runner is staffed, or held with `runner-hold:<target> until:lease:<id>|commit:<sha>|item:<id>|box:<plan>#<sig8> -- <reason>`, which releases when its clause resolves (24 h cap; a prose-only hold keeps 2 h), the commit reminder (15 minutes) is fixed in code, and there is no writer limit. The store is per-REPO, not per-session, so open items survive a restart and a fresh session inherits them.
- **Use the VERBS, not the file.** Since v10 the store is an append-only JSONL
event log, and the hook prints a `WORKLIST GUIDE` on every full stop naming the exact next command per item. `worklist.py --status <me>` renders the status table of every open item with its freshness, and `--status <me> --since-last-stop` the change rows since the last stop; the hook prints both, so the final message does not restate them. The D6 message contract: the message covers what changed this turn, decisions, operator questions and blockers, and a turn that only waited says so in one line and cites the hook's change summary.

  ```
  worklist.py --add <me> <text...>              track a new open item, prints its #id
  worklist.py --tick <me> <id> <evidence>       close it; evidence is mandatory
  worklist.py --triage <me> [--id <id>] <finding...>  big/small verdict + next command
  worklist.py --defer <me> <id> <q... DEFAULT: <action>>
  worklist.py --lease <me> <id> <+min|ISO8601Z> worker:<bg-id> [note]
  worklist.py --update <me> <id> <text...>      progress; resets the liveness ladder
  worklist.py --list --open [<me>]              every open row (large; /r-brief shows its health)
  worklist.py --list                            FULL history dump (~550 KB, avoid)
  worklist.py --review-mark <me> <id> fixed|not-a-bug|waived <arg...>   close a per-commit review finding
  worklist.py --review-commit <me>              commit the finished per-commit review files
  worklist.py --review-run <me> [<sha>]         list unreviewed commits, or review one now
  worklist.py --prune-reviews <me> [--write]    list review directories past retention; --write deletes them
  ```

A per-commit review finding is fixed before merge, always: `deferred` is retired (operator ruling 2026-10-08), and the only escape is `waived #<item> ASKED:<YYYY-MM-DDTHH:MM>Z` for a finding whose triage verdict is OPERATOR-ONLY. `check:ci-review-resolutions` refuses a deferral in CI, and the hooks refuse it at push and merge.

Item ids are hex but NOT fixed width: items migrated from the old markdown carry 12 characters, newly added ones 8. Never parse them assuming a length.
- **The store is shared, so never hand-edit it.** A second session may be running
in this worktree, and two read-modify-writes lose the loser's items silently. The verbs append one event under a lock, which is what makes concurrent use safe. The legacy markdown file is still synced for compatibility, but writing to it directly is not the interface any more.
- **Tag every item `(<session-id-prefix>)`. The tag is load-bearing, not a label.**
The hook blocks only on items tagged with THIS session (an untagged item counts as this session's, so forgetting the tag is safe but claims it). Other sessions' open items are REPORTED to the operator, never blocked on. Without ownership a second session deadlocks: it cannot do those items without racing live work in the same tree, and it must not tick or delete another session's
tracking. Never tick or remove an item belonging to another session.
- **A COMPACTION is the one case where a peer is really this same session, and `--adopt`
is how that gets said.** A compaction can hand one continuous conversation a new session id, and the rule above then fires against the session's own work. On 2026-09-02 that left four settled decisions open all night, reported to the operator every stop as a peer's, while the session reasoned about a peer that did not exist. If open items are attributed to a prefix that plausibly
WAS this session before a compaction, run `worklist.py --adopt <me> <prev>`. It records the edge only on harness evidence -- a `compact_boundary` the transcript opens with, plus conversational record uuids both transcripts share -- and there is deliberately no `--force`: two genuinely concurrent sessions share zero such records, which is what makes the check a refutation rather
than a formality. Nothing is rewritten, so the `(<prefix>)` tag keeps naming whoever really wrote the item. **Do not guess.** Same cwd, same branch and adjacent times are ROUTINE for concurrent sessions in this tree, so they prove nothing; if `--adopt` refuses, the items belong to another session.
- **Defer as a QUESTION, not a note.** Four states, and only four: `- [ ]` open,
`- [x]` done, `- [?]` needs an operator decision, and `- [>]` in-flight on BACKGROUND work. A `- [>]` lease carries a UTC expiry (max 120 min ahead) AND a `worker:<bg-id>`, because since v10 the hook VERIFIES that worker against the operating system rather than believing the claim. A worker that cannot be verified is reported as unverifiable, never accused of being dead; only a
worker the event itself has dropped counts as gone. An item with no live worker enters the 45/90/120 minute ladder: ping, then investigate, then resolve.
- **A `- [?]` must carry `DEFAULT:`, and the default EXECUTES.** Autonomy is
time-boxed, not indefinite: an unanswered deferral whose window closes becomes an order to do the default and tick it with evidence, draining a few per stop. A DEFAULT that cannot run before a set instant (a release-age window, a dated step) carries `NOT-BEFORE:<ISO8601Z>` at most 7 days after the deferral's last update, and its window does not close before then. Reserve `- [?]` for decisions that are genuinely the operator's: anything settleable from the code, the request, or a sensible default belongs to this session, and parking it as "blocked on the operator" wastes a round trip.
Thirty open deferrals is a symptom of over-asking, not a queue.
- **End with what remains**, which under this rule is short: operator-deferred
`[?]` items and last-resort items with their doors named. A "found, not fixed" entry that fits neither category means the fix-in-session rule was not followed; go back and fix it.
- **`## Remaining` is a list of things that CANNOT be done right now, not a to-do
list.** An item belongs there only if it is (a) `[?]` awaiting an operator answer, (b) `[>]` leased to a verifiably live worker, (c) waiting on a specific external run, or (d) a last-resort item with its door named. **Nothing else may appear.** A line like "blocked on: nothing" — or "next up", or "ready to start" — is not a status, it is a confession that the session is stopping
with work in hand. Delete the line and do the work.
A stop that waits on (b) or (c) also arms the session's wake-up timer, `python3 .claude/hooks/stop/wl_wake.py <me>` as a background Bash call with a `timeout` above its sleep (2400000 for the 30-minute default, since the harness's own 30-minute default kills the timer before it fires): the harness re-invokes a session only when a background task exits, so a wait on tasks that all hang never ends, and the hook's `wake-timer` invariant refuses the stop without one. One per session; a second start prints ALREADY ARMED and waits for the live timer, exiting with it.

**This is the failure this section exists to prevent, and it has happened.** Over roughly ten consecutive stops in one session, the loop was: hook pushes back -> do exactly ONE item, or only a maintenance chore (rewrite STATE.md, refresh the brief, update a plan) -> stop again -> hook pushes back. The session reported several items as "Blocked on: nothing" and stopped anyway, with
no background agent and no monitor running. The hook itself eventually fired `NOTHING HAS MOVED IN 3 CONSECUTIVE STOPS`. The operator had to intervene.

Two mechanisms make this easy to fall into, so name them:
  1. **The hook's checks become a substitute for progress.** STATE.md
     staleness, the session brief and plan freshness are each individually
     correct, and together they supply an endless stream of hook-satisfying
     NON-work. Satisfying a check is not shipping anything.
  2. **A push-back is not a work order for one item.** The hook naming the next
     item does not mean "do that one and stop". It means the queue is not
     empty. Drain it: keep going until every remaining item is genuinely (a)-(d)
     above. There are two exceptions. The first is a queue a live plan holds: with every remaining item leased to a verified-live writer or queued (`worker:queue`) behind a live plan's mutex or Owns, the hook stands down (`CONCURRENCY-SATURATED WAIT`) and stopping is correct. It still blocks on a queued item nothing holds any more, a dead writer, an expired `DEFAULT`, or a stale STATE.md in the last context band before compaction (agent/plans/PLAN-stop-hook-cap-saturated-wait.md, agent/plans/PLAN-unlimited-writers.md).
     The second is the landing tree's role: the one PR is finished and nothing else is started there. The landing tree takes fix work only while its PR is open (`pr_freeze.py`, keyed on the tree role: a `fix`, `style` or `test` commit, a record or review commit, the merge pointer bump, or a commit carrying `focus-fix:#<id>` for an open item that carries `pr:<n>`), and an idle landing tree blocks on nothing. The development tree in the main checkout always builds, commits, pushes as a backup and never waits on the landing tree; the two meet only through the handover contract and promotion (agent/plans/PLAN-simple-two-tree-loop.md).

The operator's asks decide PACKAGING, never WHETHER (rule 2). "Waiting for the operator to pick the packaging" does not block the code that would go into either one — write it under the default and let the answer choose where it lands. And a turn that ends is a turn that costs a round trip: the bar for stopping is "there is genuinely nothing left to advance", not "a defensible report
has been produced".

### 3. Verification comes before the claim

- **Run the real thing.** Output, exit-code, and error-path defects are invisible to code
reading and to mocked tests. Drive the actual command and read stdout and stderr
  SEPARATELY: a wrapper that swallows output, or progress text landing on stdout, only
shows up in the raw bytes.
- **A plan's claim about unread code is a hypothesis.** Verify the load-bearing
ones before relying on them. Approved plans are wrong about real code often enough that the first live run is part of the implementation, not a formality.
- **Do not trust a report that has not been spot-checked**, including a subagent's and
this session's own from earlier. Check the artifact, not the summary of it.
- **Name the gates that ran, and the ones that were skipped.** Before calling a failure
pre-existing or environmental, show that none of its findings are in files this session touched.
- **An error seen is an error fixed, whoever caused it** (operator ruling 2026-12-20). Every red this session sees on its way (a failing test, a flaky one, a guard misfire, a hook error, an environmental failure) is fixed in this session: inline when small, otherwise by a lease writer started in the same turn. Showing that a failure is pre-existing only says whose it is. It never closes the failure, and "unrelated to this change" is never the last word on a red. Evidence: a collapsed-settings test that flaked under load was first recorded as unrelated and left, until the operator ordered it fixed.
- **A failure stops only the work that depends on it** (operator ruling 2026-12-22). Everything else continues. Each failure is recorded at once, and all of them are reported together at the end. What passed is verified and ticked right away; nothing red is ticked and no check is weakened. Failures are fixed beside the remaining checks, then only what failed and what depends on it runs again. Work stops at once when data or secrets are at risk, or when something changes unexpectedly on hostinger or production. A failed deploy stops only what needs that deploy, and a guard's refusal is never worked around.
- **"Cannot be done here" is a claim, so probe it before making it.** Closing an item
as impossible without running the command that proves it is how work gets abandoned while sounding diligent. A CRIU pin bump was reported as needing infrastructure this session did not have; `docker version` answered in one second, and it did.

### 4. Reach for subagents on investigation and planning

Reading and thinking parallelize well here; writing does not. Use them accordingly.

- **Investigate with them by default.** Any question that means sweeping several files,
packages, or naming conventions goes to `Explore` or `general-purpose` agents rather than into this session's own context. Read-only fan-out is cheap: run several at once.
Ask each for conclusions with `file:line` evidence, never file dumps. Pick the model by the challenge: `haiku` for a bounded lookup (find the callers, list the files, classify into fixed answers), `sonnet` when the answer needs judgment across several files (does this design hold, why did this break, what would change), `opus` for adversarial or design questions (operator ruling 2026-10-04).
- **Plan with them on anything non-trivial.** For a design with real trade-offs, run
`Plan` agents (up to 3, different angles) and synthesize. Their plans are proposals, not findings: check the load-bearing claims directly before acting (see rule 3).
- **Writing agents: no limit on how many, with disjoint file ownership.** There is no writer limit (operator ruling 2026-11-23, agent/plans/PLAN-unlimited-writers.md): the harness's own concurrent-subagent ceiling is the only bound, and the Stop hook roster supervises every writer it counts; lease every writer; read-only work goes to `Plan`/`Explore`. State the exact
files each one owns and forbid it from touching any other. Two agents editing one file in the main checkout, or one agent running a repo-wide regenerate script, corrupts the tree; writers in separate leases cannot corrupt each other, and a clash surfaces as a cherry-pick conflict at landing. Also forbid `git checkout/restore/stash` and any `sync`/`regenerate` script in their prompts, for the reasons in rule 1.
Ownership is also declared per plan: each live plan's header carries `Owns:` (the globs it edits) and `Concurrency:` (`parallel`, or `exclusive -- <reason>`), and `block_plan_concurrency` refuses a writer spawn whose plan would overlap a live writer's files or break an `exclusive` plan. A live runner of a writer type that edits nothing is briefed `Owns: none -- <reason>`, so it holds no plan while its transcript shows no edit; one edit makes it a holder again.
- **Spot-check every agent's output against the artifact.** Their reports are accurate
about intent and quietly wrong about placement. Verify structure across the whole file set they touched, not just the keys or symbols they claimed to change.
- **The lead orchestrates; writers in leases build, in rolling waves.** When ready code work exists (a plan's open `[writer]` boxes, review findings, a finding's fix), the default is not to work it serially in the lead's own context. Group it by the files each piece touches, start one lease writer per file-disjoint group in ONE message, and track each with `--add` and `--lease` to its real agent id. A brief stands alone: the plan box and its signature, an `Owns:` list, the accept command, the lease rules, and a commit message passed on stdin (`./run.sh worktree commit --msg - -- <paths>`) or written under the lease's `$(git rev-parse --git-dir)/lease-msg/`, since a fixed `/tmp` name is shared across sessions and leases and `worktree commit` refuses any other path. While the writers run, the lead lands what has reported, closes review findings, makes small inline fixes, and starts live steps; a lead waiting on writers with nothing in hand has mis-scoped the wave.
  Each report is landed the same way: spot-check it, cherry-pick submodules first, run the suite on the landed tree and read its result, commit the gitlink, tick the box with the landed sha, mark the review findings, and collect the tree. A freed slot is refilled at once with ready work: newly unblocked boxes, and the review findings of landed commits as a follow-up writer, never held for a wave. A writer killed by an API error is resumed with `SendMessage`, never respawned. A blocker a writer reports (an unowned file, a missing store entry, an operator decision) becomes a tracked item at once, and the rest of the wave keeps moving.
- **A writer owns its work to the tick, and the same agent takes the follow-ups** (operator ruling ASKED:2026-12-11T04:03Z, agent/plans/PLAN-writer-chains-and-floor.md). A file group stays with one writer, resumed with `SendMessage` down its chain of dependent boxes, capped at 4 boxes or about 120k context, then handed over with its `HANDOVER` note quoted in the successor's brief. Its review findings, a deferred or red landing, and anything its report left owed go back to it while it is alive and under the cap; a fresh writer only when it is gone or over budget. Whole-plan writers and plan captains are ruled out: clustering stays by file, and briefs stay small because writers stalled at high context. Every brief runs `scripts/ci-runner/verify-changed.ts` as a verification floor IN ADDITION to the box's accept command, never replaced by it, and every report carries `FLOOR verify-changed rc=<n>`, `RED-FIRST <test> rc=<n> at <sha>` then `GREEN rc=0 at <sha>` (or `RED-FIRST none -- <why>`), `CONTEXT <tokens>`, `NEXT-OK yes|no` and a `HANDOVER` block; a report without FLOOR or RED-FIRST is partial. Before a wave the lead pins the shared names its boxes meet on and gives each writer touching migrations its own number. Live proofs stay with the per-target runners from the proof tree, and the one batch `ci:quick` run maps each red to the writer that caused it. An idle lead staffs the hand-drill boxes of every target the same way (`ready-unstaffed` names each target whose startable HAND-DRILL boxes have no runner, operator order ASKED:2026-12-17T13:26Z), and a failed box is recorded and never stops the rest.
- **Model choice is by task SHAPE and CHALLENGE, never by language or domain.** Three tiers (operator ruling 2026-10-04: "Sonnet may be needed for a bit more advanced jobs"):
Haiku for bounded READ-ONLY lookups and very small, low-risk follow-ups: search fan-out, "find every caller", bounded classification, and a one-line correction to something already read. Haiku is NOT routed write or implementation work (`D-M1`, 2026-09-23), and not an investigation whose verdict needs judgment: on 2026-10-04 four Haiku investigators returned three load-bearing claims that the lead then refuted.
Sonnet for investigation that weighs evidence across files (root causes, consolidation surveys, "is this safe"), and for implementation writers whose oracle already exists (ports, sweeps, migrations, translations). Opus when the artifact created IS the oracle: new guards, new gates, schema design, multi-file planning, anything adversarial. The i18n naturalization pipeline is a script and keeps its own `--model haiku` default. **[docs/agent-reference/model-routing.md](docs/agent-reference/model-routing.md)** carries the full rule and worked examples.

## Architecture

Self-hosted infrastructure platform. Each machine runs Docker-based repositories with encrypted, isolated environments.

### Key Concepts

- **Repository**: An isolated application deployment (e.g., `mail`, `gitlab`, `nextcloud`). Each repo has its own Docker daemon at `/var/run/rediacc/docker-<networkId>.sock`, loopback IP range (127.0.x.x/26), and mount at `/mnt/rediacc/mounts/<guid>/`.
- **Fork**: `rdc repo fork <name> --tag <tag>` makes a new repo (`<name>:<tag>`) with a fresh GUID and networkId that shares the parent's data via BTRFS reflink. **Forks are near-instant and constant-time** regardless of repo size: a 100 GB repo and a 1 GB repo fork in the same seconds. Use forks freely as the per-test isolation unit, and never assume fork cost scales with repo size.
- **Renet**: Network orchestrator on the machine. Manages compose files, loopback IPs, Docker daemon lifecycle. CLI: `sudo renet list all --json`, `sudo renet compose -- up -d`.
- **Rediaccfile**: Bash script with lifecycle functions (`up()`, `down()`, `info()`) sourced by renet during deployment.
- **Config**: CLI configuration file for connecting to machines, and a complete "universe": each config is a flat JSON file (`~/.config/rediacc/<name>.json`, default `rediacc.json`) carrying its account server and keys under `account.*`, its machines/repos/credentials, and a unique ID and version number. Its token lives beside it at `api-token-<name>.json`. Multiple named configs are supported; `--config <name>` (or `REDIACC_CONFIG`) selects one, `rdc config current` shows the active one.
- **State Provider**: Abstraction layer (`CloudStateProvider`, `LocalStateProvider`) that routes API calls based on adapter detection.
- **Config Storage**: Optional zero-knowledge encrypted config sync. Setup and management via the web portal (`/account/config-storage`), unlock via passkey with PRF or recovery code (LUKS-style key slots). One org-wide CEK encrypts every team's configs; team scoping is server-side access control, checked on every request, not cryptographic isolation (matrix: `docs/DESIGN-CONFIG-STORAGE.md` *Team scoping*).
Enabled from the CLI with `rdc vault enable` (opens an `/account/config-remote` handoff page, seeds the store from the local config on first enable); sync is implicit, and reads are served from an encrypted-at-rest local cache when the server is offline (with a staleness warning), while writes require the server and fail closed. Member management via portal.

### Packages

| Package | Description |
|---------|-------------|
| `packages/cli/` | `rdc` CLI tool (Commander.js); includes SSH/SFTP/sync/terminal utilities under `src/remote/` |
| `packages/www/` | Marketing website (Astro) |
| `packages/shared/` | Shared types, config, services (consumed by cli, www, account) |

## Search first

Before creating a new file, gate, doc, or provider, search the tree for whether it already exists — under a different name, built by another session, or documented somewhere a plan doesn't point to. Several campaign boxes closed by finding the work already landed and only the record was stale, not by doing it again.

## CLI (`packages/cli/`)

### Common Commands

The thing a command acts on is a **positional ref**, not a `--name` flag: `name`, `name:tag` for a fork, optionally `name@machine`. The machine is derived from the ref. Worked examples for status, term, repo up/sync/logs/exec and vscode are in [docs/agent-reference/cli.md](docs/agent-reference/cli.md).

### Config Setup

The default config (`~/.config/rediacc/rediacc.json`) is created automatically on first use. `rdc config init <name>` creates a named one, `--config <name>` selects it, and `rdc config current` shows the active one.

### CLI Code Structure

`packages/cli/src/` splits four ways: `commands/` (hand-registered Commander subtrees), `remote/` (SSH, SFTP, rsync, terminal, VS Code), `services/` (domain logic, no barrels) and `utils/`. The domain list and tests layout are in [docs/agent-reference/cli.md](docs/agent-reference/cli.md).

### How the Local Adapter Works

The CLI reads machine and repo config from the active config file and connects over SSH directly; `LocalResourceState` reads that file directly too.

## Terminology

When writing documentation, help text, error messages, or code comments, follow these rules:

- **No "modes"**: Say "local adapter", never "local mode".
- **One adapter**: `local` is the only adapter. The experimental cloud adapter (middleware-backed) was removed; do not reintroduce cloud/middleware terminology.
- **Config auto-creation**: Default config is created automatically on first use. Don't tell users to run `rdc config init` for the default config. `config init <name>` is for named configs only.
- **Keep docs concise**: No verbose explanations or workarounds for error messages. Document what the command does, not how to work around issues.
- **The work is the subject, not the person**: the second person and the first person stay out of prose, commit messages and PR bodies, and praise goes to the work.
R1-R18, and the single file they live in, are in [docs/agent-reference/prose-style.md](docs/agent-reference/prose-style.md), enforced by `check:ci-prose-style` and two hook guards. That gate is shrink-only, so a green means no NEW finding rather than a clean tree, and nine of the eighteen rules are advisory by declaration rather than enforced.

## i18n / Translations

English (`packages/www/src/i18n/translations/en.json`) is the source of truth; the 12 other locales are DERIVED and **naturalized**: idiomatic, never word-for-word. Optimize English first, then lock it with `npm run i18n:generate-hashes`; on an English change re-translate only the delta. `check:ci-i18n-naturalization` blocks CI when a naturalized key goes stale.

rdc (`packages/cli`) and renet (`private/renet`) are English only: a new text goes into `packages/cli/src/i18n/locales/en/cli.json` or `private/renet/pkg/i18n/locales/en.go` and is not translated.
The one exception is a text by which a person agrees to something (the Terms question and refusal, the data notice before a machine setup). It is translated in `legal.consent` of the website catalogs, rendered into `packages/shared/src/legal/consent.generated.ts`, and rdc shows it in the language `--lang`, `REDIACC_LANG`, the saved setting or the system names.
The portal console keeps its own translated command summaries in `private/account/web/src/i18n/locales/<language>/commandTexts.json`, and the website command reference keeps a translated frame (`cliReference`) around English command texts.

**Read [docs/i18n/CONVENTIONS.md](docs/i18n/CONVENTIONS.md) before touching any translation.** It carries the pipeline, the per-language ledger, and why `--model haiku` is the default.

## Local environment (setup, devbox, `./rdc.sh`)

`./run.sh setup` prepares a machine idempotently and hands back a URL: host tools, docker, the devcontainer image, then ONE devbox container per worktree behind a shared traefik proxy, so the machine publishes exactly one port. `./run.sh devbox up|status|stop|shell|logs` drives it. Servers inside the devbox must bind `0.0.0.0` (`REDIACC_DEV_BIND`) or traefik answers 502.

Bare `./rdc.sh` targets PRODUCTION. Local development is an explicit opt-in, `./rdc.sh --dev` (or `RDC_DEV=1`); bench is just another config, `./rdc.sh --config eu-bench`. There is no `RDC_PROD` or `RDC_BENCH`.

**[docs/agent-reference/local-env.md](docs/agent-reference/local-env.md)** carries the rest, and is worth reading BEFORE fighting any of it rather than after.

## Build & Test

**This monorepo uses npm, not pnpm.**

`.npmrc` enforces supply-chain hardening: `ignore-scripts=true`, `allow-git=none`. The 24h dependency freshness window is NOT npm hardening: npm never enforces it, and it lives in `.ci/config/release-age.json` (`minimum_release_age_minutes`), where the repo's dependency gates read it. The `ignore-scripts` flag blocks all dependency lifecycle scripts; after every `npm install` or `npm ci`, run `npm run install:natives` to compile the three packages that genuinely need scripts (ssh2, cpu-features, esbuild). The script passes `--ignore-scripts=false`
explicitly because `npm rebuild` otherwise silently respects the global flag and does nothing. Source of truth: `.ci/scripts/quality/check_npmrc.py`.

### One pinned npm

npm, at the exact `NPM_VERSION` in `.devcontainer/toolchain.env`, is the only supported npm, locally and in CI. `.github/actions/setup-node-npm` installs it in every workflow and is the only permitted `actions/setup-node` site; the devcontainer and every Dockerfile stage that runs `npm ci` install it too. `check:ci-lockfile` resolves each lockfile under that npm and refuses one the pinned npm would rewrite; `npm run pins -- lockfiles [<dir>]` writes the form to commit, and every `npm run pins -- bump` runs that pass itself. Bump any pinned version with `npm run pins -- bump <id>`, the line each freshness gate prints (*Bumping anything* in [docs/agent-reference/ci-gates.md](docs/agent-reference/ci-gates.md)). The lockfile pass alone exits 0 without applying a hand-changed `overrides` entry (measured 2026-09-28 on npm 11.20.0), so an override moves through `bump`, which rewrites it and runs the update.

```bash
# Install dependencies
npm install && npm run install:natives

# Build shared package (required before www or cli)
cd packages/shared && npm run build

# Type check
npx tsc --noEmit --project packages/cli/tsconfig.json

# Run tests
cd packages/cli && npm test

# Build website
cd packages/www && npm run build

# Dev server (website)
cd packages/www && npm run dev
```

## Versioning

Version source of truth: **git tags** (e.g., `v0.8.3`). No version bump commits; injected at build time only, never stored in source, so every `package.json` carries the `0.0.0-dev` placeholder and none is published to npm.

**[docs/agent-reference/versioning.md](docs/agent-reference/versioning.md)** carries `rediacc_ci.version.resolve_version`'s mechanics, the per-component injection table (CLI, CLI Docker, www, renet), and `bump.sh`'s two push-to-main-only call sites.

## Release Channels

Two channels. **edge** serves the public eu/us/asia customers (one shared Worker set per region on `<r>.rediacc.cloud`) and is released with no soak on every merge to main, or by the agent's faster path `npm run release:local -- --channel edge` (shared R2 sentinel lock; `--branch-release` ships from a pushed branch head). **stable** is the CLI channel that enterprise company Workers ride, promoted from edge by `cd-release-stable.yml` after the 7-day soak (the `publish_stable` hotfix, the `release` PR label and a green weekly `Console CI` run that contains the edge commit publish it with no soak) and released to companies through rings (`cd-enterprise-release.yml`); promotion is by a dispatch (`gh workflow run cd-release-stable.yml`, with `dry_run=true` as the free read) or by the local entry `npm run release:local -- --channel stable`, and by nothing else, and a stable deploy always needs `RELEASE_ASKED`.

**[docs/agent-reference/release-process.md](docs/agent-reference/release-process.md)** carries the channel URLs, the R2 layout, the dispatch commands, and the local entry's flags, gates and rollback.

## Media Assets (tutorial/solution videos + tutorial-narration audio)

Tutorial and solution videos and the tutorial-narration audio cache live in Cloudflare R2 (bucket `media`, served at `media.rediacc.com`), not in git. A fresh checkout has none of them and does not need them for `npm run dev`: the site fetches from the CDN at runtime and the two CI gates check the manifest, not the filesystem.

**[docs/agent-reference/media-assets.md](docs/agent-reference/media-assets.md)** carries the four prefixes, the pre-publish completeness gate that must never leave `publish-solutions.sh`, the audio-cache exception to the Cache Rule, the sync scripts, and both consequences of the 2026-08-23 history rewrite that changed every commit SHA in the repository.

## CI/CD Pipeline

CI validates everything BEFORE publish. CD is a thin promote step, and if CI fails, CD never triggers. Edge also has a local path: `release:local` publishes it from the machine, and the main-branch CI run on the released SHA stays as an after-the-fact check.

```
CI: quality -> build -> dry-run -> validate install (6 platforms) -> ci-complete
CD (auto on CI success): promote Docker -> git tag -> GitHub Release -> R2 -> deploy edge
npm run release:local -- --channel edge [--dry-run] [--workers-only --regions <list>]
```

The mac and win SEAs and install legs of a local release run in the dispatched `ops-local-release-assist.yml`.

**[docs/agent-reference/release-process.md](docs/agent-reference/release-process.md)** carries `release_mode`'s semantics (GitHub itself rejects anything but `patch`/`retry`), the hotfix and workers-only dispatch inputs, the 7-day soak / `force` behavior on the production promote, and the local entry's gates, order check, deploy records and rollback.

## Quality Gates and the BLOCKER convention

`npm run ci` runs the checks CI runs. Three things live in their own files because they are lookup material, not standing rules:

- **[docs/agent-reference/ci-gates.md](docs/agent-reference/ci-gates.md)** — what `npm run ci` covers,
the quick fix for each gate, CI failure triage, the fix cycle, watchdog and auto-retry semantics, and the rule against pushing `main` or releasing unasked. **Read it when a gate fails or before touching CI.**
- **[docs/agent-reference/suppressions.md](docs/agent-reference/suppressions.md)** — every escape hatch
(allowlists, blocklists, overrides) and the `BLOCKER:` reason each one must carry, plus the liveness gate that proves a reason is still true. **Read it before adding an entry to any allowlist, and never suppress a gate to get past it.**
- **[docs/agent-reference/TRAPS.md](docs/agent-reference/TRAPS.md)** — ways a session gets FOOLED rather
than blocked: a check that cannot fail, a ruling taken on faith, a comment that invites the deletion of the line it guards, an error that was only ever hiding the next one. **Read it when a result looks clean and the question of what it would look like if the check had not run is still unasked.**

- **Every gate carries a contract**: inputs (`paths`, `lists` or `names`, traced by `path-trace.ts --gate <id> --write`), a reuse kind and a budget; `check:ci-gate-contract` and the `block_gate_contract_edit` guard enforce it on every gate, the Stop hook's `gate-contract` duty raises when the baseline grew since the merge base, and `.ci/policy/gate-contract-baseline.json` only shrinks (agent/plans/PLAN-ciquick-gate-contract.md).

### The shape of the gate estate

Both tables below are GENERATED from `scripts/ci-runner/gates.lock.json` and `.claude/settings.json` by `npx tsx scripts/gen/gen-docs.ts --write`, and verified by `check:ci-gen-gates` and `.ci/rediacc_ci/tests/gates/test_gate_docs_gen.py` (collected by `check:ci-pytest`), which fail on drift either way. Do not hand-edit between the markers, and do not quote a number out of them into prose elsewhere: that is how `ci-gates.md` came to tell readers there were "254 fast
gates" against a live 312. Per-gate detail is in [docs/agent-reference/ci-gates.md](docs/agent-reference/ci-gates.md).

<!-- >>> gen-docs: gates-summary -->

Scans: scripts/ci-runner/gates.lock.json, folded to one row per CI lane.

| Where it runs | Registered | `gate: true` | Slow |
|---|---|---|---|
| (all lanes) | 439 | 421 | 83 |
| local-only (CI never runs it) | 28 | 13 | 5 |
| step / build-renet | 2 | 2 | 0 |
| step / plan-groups | 1 | 1 | 0 |
| step / proxy-image-smoke | 1 | 1 | 1 |
| step / proxy-wrangler-dev | 1 | 1 | 1 |
| step / quality-account | 21 | 21 | 4 |
| step / quality-ai-lab | 2 | 2 | 2 |
| step / quality-branch | 13 | 13 | 5 |
| step / quality-code | 115 | 115 | 15 |
| step / quality-content | 54 | 54 | 4 |
| step / quality-go | 14 | 14 | 4 |
| step / quality-i18n | 36 | 36 | 3 |
| step / quality-packages | 18 | 18 | 7 |
| step / quality-pytest | 1 | 1 | 1 |
| step / quality-renet | 1 | 1 | 1 |
| step / quality-security | 26 | 26 | 5 |
| step / quality-static | 74 | 74 | 8 |
| step / quality-submodule-branches | 1 | 1 | 0 |
| step / quality-wiring | 1 | 1 | 0 |
| step / quality-www-build | 18 | 15 | 17 |
| test (a gate test drives it) | 11 | 11 | 0 |

22 row(s). Generated by `npx tsx scripts/gen/gen-docs.ts --write`; do not hand-edit.

<!-- <<< gen-docs -->

The last hook row is the one to act on: a tracked file under `.claude/hooks/` that nothing reaches, transitively, from that wiring is dead code beside live guards. The `hook-guards` region of [scripts/data/doc-registry.md](scripts/data/doc-registry.md) names them.

<!-- >>> gen-docs: hook-summary -->

Scans: the `hooks` wiring in .claude/settings.json, folded to one row per event, with the unreached residue.

| Hook event | Matchers | Hook files |
|---|---|---|
| PostCompact | 1 | 1 |
| PostToolUse | 2 | 2 |
| PreCompact | 1 | 1 |
| PreToolUse | 5 | 1 |
| SessionStart | 1 | 1 |
| Stop | 1 | 1 |
| SubagentStop | 1 | 1 |
| TeammateIdle | 1 | 1 |
| WorktreeCreate | 1 | 1 |
| WorktreeRemove | 1 | 1 |
| (all events) | 15 | 6 |
| (tracked hook files nothing reaches) | - | 2 |

12 row(s). Generated by `npx tsx scripts/gen/gen-docs.ts --write`; do not hand-edit.

<!-- <<< gen-docs -->
