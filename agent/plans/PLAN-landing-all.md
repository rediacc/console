# PLAN: landing in one command -- a declared resolver table with git merge drivers, `land <id> --all` (picks, generators, checks, ticks, review records, gc), generated outputs owned by landing, migration renumbering at landing, `worktree refresh`, a lease cut that refuses a moved gitlink, safe worklist ids and leases, `--plan-boxes`, zdiff3, and messages that print the ready line

Status: approved -- ASKED:2026-12-03T10:22Z (operator ruling "Everything in one plan": all eight ranked fixes of agent/d778be9d/landing-tooling-review.md in this one plan, none done inline first, started this session; the private ~/.cache/tmp/land.sh is retired when `land --all` lands).
Owner: d778be9d.
First-Seen: 2026-12-03.
Updated: 2026-12-03.
Priority: P1 -- every lease landing stops on a journal, JSON or generated-output conflict that `land --run` does not resolve, and the private land.sh that fills the gap unions any unmatched hunk, code included.
Depends-On: no-dep -- every step builds on code already in the tree (`worktree_land_run.execute`, the generated-artifacts registry, `wl_planrec.open_boxes`, `run_gc`); PLAN-worktree-lease.md, PLAN-drain-throughput.md, PLAN-host-temp-disposal.md, PLAN-tick-tracking.md, PLAN-two-track-merge-dev.md and PLAN-stop-hook-retro-20261202.md own some of the same files, which `Concurrency:` orders, not a box dependency.
Concurrency: parallel -- Phase 1 runs seven writers on disjoint files, Phase 2 two, Phase 3 one writer and then the lead; CLAUDE.md is edited at lines 9 and 22 only, outside its gen-docs regions; a new box elsewhere on worktree_lease.py, wl_cli.py or worklist_messages.py waits for this plan's box on the same file.
Owns: agent/plans/PLAN-landing-all.md, .ci/rediacc_ci/dev/worktree_land_run.py, .ci/rediacc_ci/dev/worktree_lease.py, .ci/rediacc_ci/dev/worktree.py, .ci/rediacc_ci/dev/worktree_refresh.py, .ci/rediacc_ci/dev/worktree_commit.py, .ci/rediacc_ci/dev/land_resolvers.py, .ci/rediacc_ci/dev/land_migrations.py, .ci/config/land-resolvers.json, .ci/config/generated-artifacts.json, .gitattributes, .ci/rediacc_ci/setup/githooks.py, .claude/rediacc_hooks/git/artifacts.py, .claude/rediacc_hooks/git/githooks.py, .claude/hooks/stop/wl_cli.py, .claude/hooks/stop/worklist_messages.py, .claude/hooks/stop/wl_worktrees.py, .claude/hooks/stop/wl_checks.py, .claude/hooks/stop/wl_rebase.py, .claude/hooks/stop/wl_review.py, .claude/hooks/post-bash/review_commit.py, CLAUDE.md, docs/agent-reference/local-env.md, .claude/agents/pr-babysitter.md, .claude/commands/writers-now.md, .ci/rediacc_ci/tests/test_dev_land_resolvers.py, .ci/rediacc_ci/tests/test_dev_land_migrations.py, .ci/rediacc_ci/tests/test_dev_worktree_land_run.py, .ci/rediacc_ci/tests/test_dev_worktree_lease.py, .ci/rediacc_ci/tests/test_dev_worktree_refresh.py, .ci/rediacc_ci/tests/test_dev_worktree_commit.py, .ci/rediacc_ci/tests/test_setup_githooks.py, .claude/rediacc_hooks/tests/test_githook_generated_artifacts.py, .claude/rediacc_hooks/tests/test_githook_lease_landing_owned.py, .claude/rediacc_hooks/tests/test_wl_add_id_only.py, .claude/rediacc_hooks/tests/test_wl_lease_replace.py, .claude/rediacc_hooks/tests/test_wl_plan_boxes.py, .claude/rediacc_hooks/tests/test_wl_unlanded_line.py, .claude/rediacc_hooks/tests/test_review_commit_hook.py
Live-Proof: none -- tooling only (worktree verbs, git hooks, setup, the Stop hook and landing), no deployed surface: "Deploy tooling and proof tooling are not surfaces" in docs/agent-reference/plan-records.md

## Rulings

- R1 (ASKED:2026-12-03T10:22Z): one plan carries all eight ranked fixes of the review; none lands inline ahead of the plan, and the work starts this session.
- R2 (same ruling): the private `~/.cache/tmp/land.sh` with `jfix.py`, `j3.py` and `union.py` is retired when `land --all` lands a real lease (box LX1); after that no doc, brief or STATE names it.
- R3 (the review's recommendation, adopted by R1): the resolver table `.ci/config/land-resolvers.json` is the one source; `.gitattributes` carries a block generated from its console rows, setup registers the drivers, and the lander calls the same functions directly, so a plain cherry-pick, rebase or `/branch-rebase` and `land --all` resolve the same way.
- R4 (the review, section 3): migration numbers are renumbered when they land; a migration whose tag bench has applied is never renumbered; the reservation verb is out of scope.
- R5 (the review, item 4): generated outputs belong to landing; a lease commit is never refused for a stale generated file, and the lander regenerates.
- Out of scope (named in the review, not ranked): the SubagentStop line that appends the land command to the lead's context, the pre-bash advisory on a raw `git cherry-pick` of lease shas, and `worktree migration-reserve`.

## Context (checked 2026-12-03 against the tree)

1. `land --run` exists and does more than the docs say: `cmd_land` accepts `--ticks` and `--run` (.ci/rediacc_ci/dev/worktree_lease.py:1194-1213, `_cmd_run` :1182); `execute` (.ci/rediacc_ci/dev/worktree_land_run.py:319-350) refuses a staged index, lands each submodule and then its gitlink commit, picks console commits one at a time and marks `Fixes-Review:` findings; `after_picks` (:376-414) places new tests on shards and runs `--apply-ticks`. It does not run `land --ticks --run`, `--review-commit` or `gc`, and a refused old pending tick row makes the whole run exit 1 (measured 2026-12-03 on agent-acef834528ea283e2: picks landed, `step apply-ticks rc=1` from four unrelated refused rows).
2. Only one conflict class is resolved: hunks inside `gen-docs` regions (`confined_to_generated` :64-78, `keep_head_hunks` :193, `_resolve_generated` :231-273, console picks only). Submodule picks go through one `cherry-pick -x <all shas>` (:286) and stop on any conflict, so a drizzle journal conflict in private/account always stops the run.
3. land.sh takes HEAD for seven hand-listed globs, sends `*_journal.json` to jfix.py, every `*.json` to j3.py and every other path to union.py, hiding git's output. j3.py lets the pick's side win a same-key conflict with no stop and ignores deletions; jfix.py appends journal entries but never renames the `.sql` file and only works from inside private/account; union.py concatenates ours and theirs for any file, code included.
4. `.ci/config/generated-artifacts.json` declares 13 artifacts with `outputs`, `inputs` and `generator`; two generators are hand edits; `doc-regions` lists whole files whose hand edits a take-HEAD would drop. Several outputs on land.sh's list are absent from the registry (13 `*.generated.ts` files such as packages/shared/src/legal/*.generated.ts, the 13 `cli-application.md`, docs/ci-overhaul/07-port-brief.md).
5. The lease commit hook refuses a stale artifact whether or not the commit is in a lease (`pre_commit`, .claude/rediacc_hooks/git/githooks.py:1263-1274; refusal :1472-1476); `cp.lease_root` is already read there.
6. private/account/drizzle tops out at 0191 (0189 is a gap in file numbers); the journal oracle is private/account/tests/integration/migration-journal.test.ts:11-27 (`when` strictly increases, `idx` equals position, tags equal files). On 2026-12-03 two parallel writers both numbered 0188 and the lead renumbered one by hand (d47f3485).
7. Bench applies migrations from whatever checkout deployed (.ci/rediacc_ci/ops/deploy_bench.py:1181-1186) and keeps no applied-tag list; `.ci/cache/live-deploys/bench-*.json` records the account checkout.
8. `make_lease` (.ci/rediacc_ci/dev/worktree_lease.py:543) cuts at the committed tip, so an uncommitted moved gitlink is silently absent from the lease (measured 2026-12-03: a follow-up writer's lease lacked account 1e878e2c and was respawned). No verb moves a lease forward; `.claude/rediacc_hooks/guards/block_lease_boundary.py:41-43` refuses merge, rebase and cherry-pick in a lease.
9. `--add` prints `added #<id>` on stdout and `WARNING: similar open item: #<X>` on stderr (.claude/hooks/stop/wl_cli.py:2047-2053), so a `2>&1 | grep '#'` reads the wrong id; `--lease` does not refuse an item another live worker holds (measured 2026-12-03: two runners leased onto #5e90e5c3).
10. The only listing of box signatures is `--plan-tick <me>` (.claude/hooks/stop/wl_cli.py:761-771); `wl_planrec.open_boxes` (.claude/hooks/stop/wl_planrec.py:2350) takes plan text, not a path.
11. `--plan-tick --write` rewrites agent/plans/QUEUE.md (.claude/hooks/stop/wl_planrec.py:1662), but its success text `CLI_PLANTICK_WROTE` (.claude/hooks/stop/worklist_messages.py:2921-2935) omits QUEUE.md, so the next commit is refused by `plan-renders`.
12. The review note "Review records ... ride the next commit" (.claude/hooks/stop/wl_review.py:3199-3202) prints during a cherry-pick sequence whose records the landing commits anyway.
13. `V_WORKTREE_UNLANDED` (.claude/hooks/stop/worklist_messages.py:3611-3621) and `unlanded_lines` (.claude/hooks/stop/wl_worktrees.py:784-796) say commits land "through the lines `land` prints"; CLAUDE.md:9, CLAUDE.md:22, docs/agent-reference/local-env.md:43, .claude/agents/pr-babysitter.md:79 and .claude/commands/r-writers.md:119 describe the same print-and-pick routine.
14. .ci/rediacc_ci/setup/githooks.py sets only `core.hooksPath`; no repository carries `merge.*` config; git 2.53 supports `zdiff3`.

## Design

### D1. The resolver table, the merge drivers and `land <id> --all` (rank 1)

`.ci/config/land-resolvers.json` (schema 1) holds ordered `rules` of `{repo, glob | from, resolver, why}`, first match wins. Resolvers live in `.ci/rediacc_ci/dev/land_resolvers.py`, each a pure `(base, ours, theirs, path) -> Resolved | Stop(reason)`:
- `identical` (a pre-pass on every path): byte-equal sides take one copy.
- `gen-docs-region`: the existing region resolver, then `gen-docs --write`.
- `generated`: takes ours for named registry artifacts (`cli-contract`, `skill-reference`, `plan-renders`, `gates-lock`, `command-tree`, `plan-boxes`, `i18n-hashes`); the lander then runs the registry generator; a hand-edit generator is refused at table load.
- `json-3way`: key-level merge; the same key set two ways, a delete against a change, a list changed on both sides or unparsable input is a Stop naming the JSON pointer; first row `packages/www/src/i18n/translations/.naturalized-hashes.json`.
- `union`: only declared append-only line ledgers (`agent/ledgers/*.jsonl`); the function itself refuses any other path, so a code-file conflict never unions.
- `drizzle-journal`: `repo: private/account`, `drizzle/meta/_journal.json`: appends theirs' new entries, renumbers `idx`, raises `when`; two entries sharing a number prefix stop (the lander's renumber case, D3).
- Anything unmatched stops with the paths.

`land_resolvers.py attributes --write` renders the console rows into a marked `.gitattributes` block; `check` refuses a glob matching no tracked file, an unknown registry id, a drifted block and a union glob matching code; `driver <name> %O %A %B %P` is the git merge driver, writing `git merge-file`'s marked result and exiting 1 when it cannot resolve. In the lander, unmerged paths are classified and resolved from the index stages; submodule picks run one commit at a time when a resolver or renumber may apply.

`./run.sh worktree land <id> --all --me <me>` refuses inside a lease, with a staged index, with a pick or sequencer in progress, with a dirty lease, or while another land holds `<git-common-dir>/rediacc-land.lock`. Steps, one `step <name> rc=<n>` line each, stopping at the first red: picks with resolvers (submodules, gitlink, console); generate (D2); check (each served box's backticked Accept commands followed by `rc 0`, plus any `Land-Check:` trailer, else `npm run ci -- --narrow`; plus the migration-journal test when a migration landed); `land --ticks --run` then `after_picks` (where refused rows of OTHER leases no longer fail the step); `worklist.py --review-commit <me>`; `run_gc(write=True, only=<id>)`. Tick writes are not committed: the run prints the one combined commit line.

### D2. Generated outputs belong to landing; `worktree commit`; one combined tick commit (rank 2)

In a lease, `artifacts_pre_commit` and `gen_docs_pre_commit` print `landing-owned: <id> (<outputs>) is regenerated by land --all` and do not refuse; outside a lease nothing changes. The registry gains the outputs land.sh listed that it lacks, each with its generator. The lander's generate step runs each artifact whose inputs the picks changed and commits once when an output moved; a failing generator stops; a dirty input in the main checkout stops first. `./run.sh worktree commit --msg <file> -- <paths>` is the lease's one non-compound commit call with every hook in force. `CLI_PLANTICK_WROTE` names one combined commit including agent/plans/QUEUE.md.

### D3. Migration renumbering at landing (rank 3)

`.ci/rediacc_ci/dev/land_migrations.py` runs on each private/account pick that adds `drizzle/NNNN_<slug>.sql` (picked with `-x -n`). When HEAD already holds NNNN: rename to max+1, rewrite the journal entry (`tag`, `idx`, `when`), rewrite the full old tag in `tests/**` and `scripts/**` and rename a `migration-NNNN-<slug>.test.ts`, run the journal oracle in process, then commit with the lease commit's message and its cherry-pick line. A tag applied on bench (present in a bench record's account checkout, or listed by `wrangler d1 migrations list --remote`) stops; an unreadable record stops; `--bench-unapplied <tag>` goes on and is recorded.

### D4. `worktree refresh <id>` and the lease cut on a moved gitlink (rank 4)

`make_lease` refuses when a held submodule's index gitlink differs from the tip's or the tip's gitlink is a strict ancestor of the submodule HEAD, naming both shas and the ready gitlink commit; `--at-committed-gitlinks` (CLI only) cuts anyway and names what the lease lacks. `./run.sh worktree refresh <id>` (lead, main checkout) moves a commit-free lease to the live tip, or rebases a lease with commits onto it (aborting byte-identical on conflict), moving the pin by compare-and-swap and recording `refreshed_from`; it refuses a dirty lease, a held land lock or a run inside a lease. `wl_rebase.REBASE_RECIPE` names it.

### D5. Messages, CLAUDE.md and the review hook drive `--all` (rank 5)

The UNLANDED LEASE block and each row print the ready `./run.sh worktree land <id> --all --me <me>` with the commit count and the predicted resolver classes. `surface_new` holds the "ride the next commit" note while a pick or sequencer is in progress or `rediacc-land.lock` names a live pid. CLAUDE.md:9 and :22 and the three docs of Context 13 name `land <id> --all --me <me>` as the routine and `land <id>` as the dry reading.

### D6. `--add --id-only` and the double-lease refusal (rank 6)

`--add <me> --id-only <text>` prints only the bare id; the similar-item warning carries no `#`; `--lease` refuses an item with a fresh lease held by a different live (or unknowable) worker, naming `--replace`, which admits it and records `replaced:<old>`.

### D7. `worklist.py --plan-boxes <plan>` (rank 7)

Read-only: per open box in file order, `sig8  clause-ids|all  <first 88 characters>`, then the ready `Plan-Box: <plan>#<sig8> clauses=<ids|all>` trailer; an unknown plan or one with no open box exits 2.

### D8. `merge.conflictStyle=zdiff3` and the drivers in setup (rank 8)

The setup githooks phase sets `merge.conflictStyle=zdiff3` and each `merge.rediacc-<name>.driver` in the console and every checked-out submodule store, writes each submodule's `info/attributes` block, reports missing values as pending, and is idempotent.

## Boxes

Phase 1 starts seven writers at once (RS1, MG1, GA1, the LC1-RF1-WC1 chain, the WL1-WL2 chain, ST1, RV1); Phase 2 two (the LA1-LA2 chain, MS1); Phase 3 one writer (DC1) and then the lead (LX1). Every box writes its tests first.

### Phase 1: resolvers, migrations, lease verbs, worklist verbs, setup, review hook

- [x] RS1 [writer] The resolver table and drivers per D1 in .ci/rediacc_ci/dev/land_resolvers.py, .ci/config/land-resolvers.json and the generated `.gitattributes` block; tests first in fixture repos, each resolver with a positive control and a must-stop control: `identical` takes one copy of equal sides and a `.ts` hunk with unequal sides stops; `union` keeps both appended lines of a `.jsonl` ledger and a `.ts` path stops (also when called directly), so a code-file conflict never unions; `json-3way` merges disjoint keys and stops on the same key with different values, delete against change, a list changed on both sides and unparsable input; `generated` takes ours and a hand-edit generator id is refused at load; `drizzle-journal` appends and renumbers and two entries with one number prefix stop; an unmatched path stops; a failed driver leaves a plain marked conflict; a repository without the driver config merges as plain text; `check` refuses an unmatched glob, an unknown registry id, a drifted block and a union glob matching code. Accept: `PYTHONPATH=.ci python3 -m pytest -q .ci/rediacc_ci/tests/test_dev_land_resolvers.py` rc 0 and `PYTHONPATH=.ci python3 .ci/rediacc_ci/dev/land_resolvers.py check` rc 0.
  Needs: none
    (ticked) 2026-12-03T11:47:12Z by d778be9d: RS1 landed as ddee3a2f97 with its Plan-Box trailer; the writer's accept ran rc 0 in the lease and again on the landed tree before the pick
- [x] MG1 [writer] Migration renumbering per D3 in .ci/rediacc_ci/dev/land_migrations.py; tests first in a fixture account repo: two leases both adding 0189 land as 0189 and the next free number with the file renamed, the journal contiguous with `when` increasing and tags equal to files, the full tag rewritten in tests and scripts, and a `migration-0189-<slug>.test.ts` renamed; the control fails with renumbering off; a free number is untouched; must-stop: tags not matching files, a tag in a bench record's account checkout, an unreadable record; `--bench-unapplied <tag>` goes on and is recorded. Accept: `PYTHONPATH=.ci python3 -m pytest -q .ci/rediacc_ci/tests/test_dev_land_migrations.py` rc 0.
  Needs: none
    (ticked) 2026-12-03T11:47:13Z by d778be9d: MG1 landed as 52dc1ec289 with its Plan-Box trailer; the writer's accept ran rc 0 in the lease and again on the landed tree before the pick
- [x] GA1 [writer] Generated outputs belong to landing per D2 in .claude/rediacc_hooks/git/artifacts.py and .claude/rediacc_hooks/git/githooks.py, and the registry gains the outputs land.sh listed that it lacks, each with its generator, in .ci/config/generated-artifacts.json; tests first: a lease commit with a stale output is admitted with the `landing-owned` note and runs no checker; a lease commit with a drifted gen-docs region is admitted; the same commits in the main checkout are still refused; every enrolled entry's control still refuses through the real hook. Accept: `PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest -q .claude/rediacc_hooks/tests/test_githook_lease_landing_owned.py .claude/rediacc_hooks/tests/test_githook_generated_artifacts.py` rc 0 and `npm run check:ci-generated-artifacts` rc 0.
  Needs: none
    (ticked) 2026-12-03T11:47:14Z by d778be9d: GA1 landed as 8c9fdb7567 with its Plan-Box trailer; the writer's accept ran rc 0 in the lease and again on the landed tree before the pick
- [x] LC1 [writer] The lease cut refuses a moved gitlink per D4 in `make_lease` and `_parse` of .ci/rediacc_ci/dev/worktree_lease.py; tests first: a submodule checkout ahead of the committed gitlink refuses `lease` with both shas and the ready gitlink commit line and leaves nothing behind; a staged differing gitlink refuses; `--at-committed-gitlinks` cuts and names what the lease lacks; `lease-hook` refuses the same state; a submodule behind or diverged does not refuse; the landing tree is not judged. Accept: `PYTHONPATH=.ci python3 -m pytest -q .ci/rediacc_ci/tests/test_dev_worktree_lease.py` rc 0.
  Needs: none
    (ticked) 2026-12-03T12:26:18Z by d778be9d: LC1 lease cut refusal landed in bb443030cc; the 14 kept-group tests now run: full test_dev_worktree_lease.py 255 passed rc 0 after the group-lock fix 0210b73aa0
- [x] RF1 [writer] `./run.sh worktree refresh <id>` per D4 in .ci/rediacc_ci/dev/worktree_refresh.py, registered in .ci/rediacc_ci/dev/worktree.py, and the lease-behind recipe in .claude/hooks/stop/wl_rebase.py naming it; tests first: a commit-free lease moves to the live tip with submodule trees at the new gitlinks; a lease with commits rebases and its pin moves by compare-and-swap with `refreshed_from` recorded; a conflicting rebase aborts byte-identical with the paths named; a dirty lease, a held land lock and a run inside a lease refuse. Accept: `PYTHONPATH=.ci python3 -m pytest -q .ci/rediacc_ci/tests/test_dev_worktree_refresh.py .ci/rediacc_ci/tests/test_dev_worktree.py` rc 0.
  Depends on: LC1.
  Needs: none
    (ticked) 2026-12-03T11:53:32Z by d778be9d: RF1 worktree refresh landed as 078cb7a345, accept test_dev_worktree_refresh.py plus test_dev_worktree.py rc 0
- [x] WC1 [writer] `./run.sh worktree commit --msg <file> -- <paths>` per D2 in .ci/rediacc_ci/dev/worktree_commit.py, registered in worktree.py; tests first: in a lease it adds and commits exactly the named paths with every commit hook in force (a missing `Plan-Box:` trailer is still refused); outside a lease, with no paths and with a missing message file it refuses and writes nothing. Accept: `PYTHONPATH=.ci python3 -m pytest -q .ci/rediacc_ci/tests/test_dev_worktree_commit.py` rc 0.
  Depends on: RF1.
  Needs: none
    (ticked) 2026-12-03T11:53:33Z by d778be9d: WC1 worktree commit landed as 078cb7a345, accept test_dev_worktree_commit.py 5 passed rc 0
- [x] WL1 [writer] `--add --id-only` and the double-lease refusal per D6 in .claude/hooks/stop/wl_cli.py; tests first: `--id-only` prints the bare id alone; the similar-item warning carries no `#`; plain `--add` is otherwise unchanged; `--lease` on an item held fresh by another live worker refuses and names `--replace`; an unreadable snapshot refuses the same way; `--replace` admits and records `replaced:<old>`; a holder absent from a readable snapshot is admitted with a stderr line; release and same-worker re-lease are unchanged. Accept: `PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest -q .claude/rediacc_hooks/tests/test_wl_add_id_only.py .claude/rediacc_hooks/tests/test_wl_lease_replace.py .claude/rediacc_hooks/tests/test_wl_leases.py .claude/rediacc_hooks/tests/test_wl_add_many.py` rc 0.
  Needs: none
    (ticked) 2026-12-03T11:47:15Z by d778be9d: WL1 landed as 220995bf22 with its Plan-Box trailer; the writer's accept ran rc 0 in the lease and again on the landed tree before the pick
- [x] WL2 [writer] `worklist.py --plan-boxes <plan>` per D7 in wl_cli.py; tests first: a plan with three open boxes and one ticked prints three rows in file order with sig8, clause ids (or `all`) and the first line, each followed by its ready `Plan-Box:` trailer; an unknown plan and a plan with no open box exit 2; nothing is written. Accept: `PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest -q .claude/rediacc_hooks/tests/test_wl_plan_boxes.py` rc 0.
  Depends on: WL1.
  Needs: none
    (ticked) 2026-12-03T11:47:16Z by d778be9d: WL2 landed as 220995bf22 with its Plan-Box trailer; the writer's accept ran rc 0 in the lease and again on the landed tree before the pick
- [x] ST1 [writer] zdiff3 and the drivers in setup per D8 in .ci/rediacc_ci/setup/githooks.py; tests first in a fixture with one submodule: `install` sets `merge.conflictStyle=zdiff3` and every `merge.rediacc-<name>.driver` in both stores and writes the submodule's `info/attributes` block; a second run changes nothing; a different existing value is replaced and named; `check_row` reports a missing driver as pending. Accept: `PYTHONPATH=.ci python3 -m pytest -q .ci/rediacc_ci/tests/test_setup_githooks.py` rc 0.
  Needs: none
    (ticked) 2026-12-03T11:47:17Z by d778be9d: ST1 landed as 72e82f5380 with its Plan-Box trailer; the writer's accept ran rc 0 in the lease and again on the landed tree before the pick
- [x] RV1 [writer] The review hook holds its commit note during a pick sequence per D5 in .claude/hooks/post-bash/review_commit.py and .claude/hooks/stop/wl_review.py; tests first: with `CHERRY_PICK_HEAD`, with a sequencer directory, and with a `rediacc-land.lock` naming a live pid, a fresh record surfaces its findings without the note; a dead-pid lock and a quiet repository print the note as today. Accept: `PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest -q .claude/rediacc_hooks/tests/test_review_commit_hook.py` rc 0.
  Needs: none
    (ticked) 2026-12-03T12:51:26Z by d778be9d: RV1-review-hook-holds-its-note-during-picks landed in 21857c296d; the writer's accept tests rc 0 in the lease

### Phase 2: the lander and the messages

- [x] LA1 [writer] Resolvers and renumbering inside the picks per D1 and D3 in .ci/rediacc_ci/dev/worktree_land_run.py; tests first: a console pick conflicting on a generated output, on `.naturalized-hashes.json` with disjoint keys and on a gen-docs region lands in one run; a submodule pick conflicting on the journal lands with the gitlink commit after it; two leases adding the same migration number land with the second renumbered; must-stop: a `.ts` conflict stops with the pick in progress and the path named, a same-key JSON conflict stops naming the pointer, a failing generator stops; the existing tests still pass. Accept: `PYTHONPATH=.ci python3 -m pytest -q .ci/rediacc_ci/tests/test_dev_worktree_land_run.py` rc 0.
  Depends on: RS1, MG1, WC1.
  Needs: none
    (ticked) 2026-12-03T13:20:10Z by d778be9d: LA1 resolvers and renumbering inside the picks landed in a59c4610a7; land_run tests 49 passed rc 0 in the lease
- [x] LA2 [writer] `./run.sh worktree land <id> --all --me <me>` per D1 and D2 in worktree_land_run.py, `cmd_land` of worktree_lease.py and the land help in worktree.py; tests first: a fixture lease lands with one rc line per step in order and the tree is collected; generate commits once and only when an output moved; a dirty generator input stops before any generator; the check step runs each served box's Accept commands and a `Land-Check:` trailer and stops on a red one with the lease kept, falling back to the narrow run; refused pending-tick rows of other leases do not fail the apply-ticks step; the land lock is written and removed on success and failure and a second concurrent land refuses; `--all` refuses inside a lease, with a pick in progress and with a dirty lease; the combined tick commit line is printed and nothing is committed for the ticks. Accept: `PYTHONPATH=.ci python3 -m pytest -q .ci/rediacc_ci/tests/test_dev_worktree_land_run.py .ci/rediacc_ci/tests/test_dev_worktree_lease.py` rc 0.
  Depends on: LA1.
  Needs: none
    (ticked) 2026-12-03T13:20:11Z by d778be9d: LA2 land --all landed in d1b606f5fd; land_run and lease tests 336 passed rc 0 in the lease
- [x] MS1 [writer] The messages per D5 and D2 in .claude/hooks/stop/worklist_messages.py, .claude/hooks/stop/wl_worktrees.py and the two call sites in .claude/hooks/stop/wl_checks.py: the UNLANDED LEASE block and each row print the ready `./run.sh worktree land <id> --all --me <me>` with the commit count and predicted resolver classes, and `CLI_PLANTICK_WROTE` names one combined commit including agent/plans/QUEUE.md; tests first: two unlanded leases render both ready lines with the session prefix, a lease touching a `.ts` and a journal lists `identical, drizzle-journal, unmatched`, the held and receipt variants still render, and the plan-tick text lists all five paths. Accept: `PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest -q .claude/rediacc_hooks/tests/test_wl_unlanded_line.py` rc 0.
  Depends on: RS1.
  Needs: none
    (ticked) 2026-12-03T12:51:27Z by d778be9d: MS1-unlanded-lease-rows-and-wording landed in f909a7e66e; the writer's accept tests rc 0 in the lease

### Phase 3: the wording, then a real landing

- [x] DC1 [writer] The wording per D5: CLAUDE.md:9 and :22, docs/agent-reference/local-env.md:43, .claude/agents/pr-babysitter.md:79 and .claude/commands/writers-now.md:260 name `./run.sh worktree land <id> --all --me <me>` as the landing routine, `land <id>` as the dry reading, `worktree refresh <id>`, `worktree commit`, the gitlink refusal and `--plan-boxes`; no text says `land` only prints. Accept: `npm run check:ci-prose-style` rc 0 and `npm run check:ci-gen-gates` rc 0 and `! grep -n "it only prints" CLAUDE.md` rc 0.
  (corrected 2026-12-23, lead d778be9d) .claude/commands/writers-now.md:260 now at .claude/commands/r-writers.md:119
  Depends on: LA2, MS1, WL2.
  Needs: none
    (ticked) 2026-12-03T12:51:28Z by d778be9d: DC1-landing-wording landed in 92181c3c65 (corrected: the first note named the tick batch 794927a068); the writer's accept tests rc 0 in the lease
- [ ] LX1 [lead] Land DC1's lease from the main checkout with `./run.sh worktree land <id> --all --me d778be9d` end to end, paste its step lines into the tick, then retire the private helpers (`~/.cache/tmp/land.sh`, `jfix.py`, `j3.py`, `union.py` deleted) and confirm no doc, brief or STATE names them. Accept: `./run.sh worktree land <id> --all --me d778be9d` rc 0 and `! grep -rn "cache/tmp/land" CLAUDE.md docs .claude agent/plans agent/d778be9d/STATE.md` rc 0.
  Depends on: DC1.
  Needs: none

## Open rulings

1. The check step's source. DEFAULT: the served boxes' Accept commands plus a `Land-Check:` trailer, else `npm run ci -- --narrow`.
2. Committing the ticks. DEFAULT: `--all` writes the ticks and prints one combined commit, keeping CLAUDE.md:22's single tick batch.
3. The lease cut override. DEFAULT: `--at-committed-gitlinks` on the CLI only.
4. Unknown bench state for a renumber. DEFAULT: stop; `--bench-unapplied <tag>` is the lead's typed decision.
5. The first `json-3way` rows. DEFAULT: `.naturalized-hashes.json` only.

## Risks

1. A bench deploy record holds only the latest deploy per region, so the bench refusal treats a failed remote migrations read as unknown (Open ruling 4).
2. `refresh` moves a pin non-forward; the old tip stays in the lease record and the conflict path aborts with the lease unchanged.
3. The `generated` driver in a plain rebase leaves the target's output; the next commit's artifact check or `land --all` regenerates it.
4. The check step runs commands read from committed plan text, the same ones the lead runs by hand; only backticked commands followed by `rc 0` are taken.
