# Landing tooling review (lead d778be9d, 2026-12-03)

Operator question: why the private `~/.cache/tmp/land.sh`, and how should the worktree tracing, landing and hook system improve.

## Short answer

The internal tool already exists and does more than CLAUDE.md says. `./run.sh worktree land <id> --run --me <me>` (`.ci/rediacc_ci/dev/worktree_lease.py:1182-1213`, core `.ci/rediacc_ci/dev/worktree_land_run.py:319`) lands the submodule picks, commits the gitlink in the same run, lands the console picks, waits out index locks, places new tests on shards, marks `Fixes-Review:` findings and runs `--apply-ticks`. Two things pushed the lead to land.sh:

- The tool resolves only one conflict class: hunks inside `gen-docs` regions (`worktree_land_run.py:64`, `:231`). Every other conflict stops the run. land.sh adds three more classes: generated files (take HEAD), the drizzle `_journal.json` (renumber) and `*.json` (3-way key merge). Its fallback, `union.py`, concatenates both sides of any hunk, which is unsafe on code.
- The docs say it only prints. CLAUDE.md ("it only prints: `git cherry-pick -x` per commit") and the Stop hook's `V_WORKTREE_UNLANDED` (`.claude/hooks/stop/worklist_messages.py:3611`, "lands through the lines `land` prints") never mention `--run`. That is a documentation defect.

## Per evidence item

| # | Already offered | Gap | Fix |
|---|---|---|---|
| 1 | `land --run`: picks, gitlink, gen-docs resolver, shard placement, review marks, ticks (`worktree_land_run.py:319,376`) | Resolves gen-docs hunks only, and stops on journal, JSON and generated-output conflicts. No gc and no `--ticks --run` at the end. | Add a declared resolver table (below) and a `land <id> --all` that runs land, the suite, ticks and gc. |
| 2 | The oracle exists: `private/account/tests/integration/migration-journal.test.ts:11-25` (contiguous idx, increasing `when`, tags == files) | No allocation and no renumbering | Renumber the migration when it lands (section 3) |
| 3 | `make_lease` cuts at the committed tip (`worktree_lease.py:543`). `wl_rebase.behind_block` rebases a lease only after a merge (`.claude/hooks/stop/wl_rebase.py:231`). | A lease cut while the main checkout holds an uncommitted moved gitlink (`SC..`) silently lacks that submodule commit. No verb moves a lease forward, and `block_lease_boundary.py:42` refuses `merge`. | (a) `lease` refuses, or warns, when the main checkout has a moved gitlink row. `land --run` already commits the gitlink in the same run, so it closes this window. (b) Add `./run.sh worktree refresh <id>`, which the lead runs: it detaches a lease with no unlanded commits onto the live tip and updates the submodules, and rebases one that has commits. |
| 4 | `.ci/config/generated-artifacts.json` declares each artifact's `outputs`, `inputs` and `generator`. The `githooks.py` pre-commit runs `artifacts.py`. | A writer's brief forbids generators while the hook demands them, and land.sh then throws the writer's regeneration away (take HEAD). The lease work is wasted both ways. | Make generated outputs landing-owned: inside a lease, `artifacts.py` reports a stale artifact and does not refuse. `land --run` regenerates every artifact whose inputs the picks touched, using the registry's `generator`, and commits once. |
| 5 | `wl_planrec.open_boxes(text)` (`.claude/hooks/stop/wl_planrec.py:2350`). `land_plan` validates sigs (`worktree_lease.py:781`). | There is no CLI that lists the sigs | Add `worklist.py --plan-boxes <plan>`, printing `sig8  clause-ids  first line`. writers-now briefs then print the ready `Plan-Box:` trailer. |
| 6 | none (the harness refuses compound git commands in an isolated tree) | Writers split add and commit into separate calls | Add a lease verb, `./run.sh worktree commit --msg <file> -- <paths>`: add, regenerate the declared artifacts, then the pathspec commit, in one non-compound call. |
| 7 | The `WorktreeCreate` and `WorktreeRemove` hooks route the `isolation: worktree` tool through `lease-hook` and `gc-hook` (`worktree_lease.py:2340,2364`), so both kinds are the same lease. | Nothing collects a landed tree. The harness removes a tree only if it is unchanged. | Make `land --all` end with `run_gc(write=True, only=id)`. The UNLANDED LEASE message prints the exact `land <id> --all --me <me>` line for each lease. |
| 8 | `--add` prints `added #id` to stdout and `WARNING: similar open item: #X` to stderr (`.claude/hooks/stop/wl_cli.py:2047-2053`). `--lease` takes any open item and does not check for an existing `[>]` held by a live worker (`wl_cli.py:2324`, `wl_store.py:1710`). | A `2>&1 \| grep '#'` caught #X. A second lease then stacked onto a live one. | `--add --id-only` prints only the bare id, and the warning text drops the `#`. `--lease` refuses an item that is `[>]` to a different verified-live worker unless `--replace` is given. |
| 9 | `artifacts.py` `plan-renders` (`agent/plans/QUEUE.md`, `agent/INDEX.md`) and `doc-regions` are `commit` / `commit-dedicated` checks | Each stale render costs a refused commit and a retry. A tick touches the plan, `.ci/config/plan-boxes.json` and the renders. | `--plan-tick` and `land --ticks --run` regenerate the renders and the ledger and stage them in the same call. The refusal text prints the one combined command. |
| 10 | `post-bash/review_commit.py` triggers on a cherry-pick, and `--review-commit` exists | Records from a pick sequence wait for the next commit | `land --all` ends with `worklist.py --review-commit <me>` once the picks are finished. |
| 11 | none | Both sides made the same split and it still conflicted. `union.py` would duplicate the lines. | Set `merge.conflictStyle=zdiff3` in the setup githooks phase so identical edges collapse. The resolver table gains `identical-sides → take one`, and union is restricted to declared append-only files. |

## 2. Retire land.sh: what `land` must gain

1. **A declared resolver table, `.ci/config/land-resolvers.json`**, mapping a glob to a resolver. Its entries:
   - `generated` takes HEAD, then runs the registry generator. It reuses the `outputs` in `generated-artifacts.json` instead of land.sh's hand-written glob list.
   - `drizzle-journal` appends the pick's new entries after HEAD's, renumbers idx, raises `when`, and renames the `.sql` file (section 3).
   - `json-3way` merges at key level and fails on the same key with different values. It applies only to the declared JSON files (hash ledgers, baselines), never to every `*.json`.
   - `union` is for append-only `*.jsonl` ledgers.
   - `identical` covers hunks where ours == theirs.
   - Anything unmatched stops the run with the paths, as it does today.

   An alternative carrier is `.gitattributes` `merge=<driver>` plus drivers registered by `.ci/rediacc_ci/setup/githooks.py`. Then a plain `git cherry-pick`, rebase or `/branch-rebase` resolves the same way in either tree. This carrier is the recommended one: one table, and every git operation uses it.
2. **Controls.** Each resolver has a fixture repo test in `.ci/rediacc_ci/tests/test_dev_worktree_land_run.py`, and each test pairs a positive case with a must-stop case:
   - `json-3way`: the same key with different values stops.
   - `drizzle-journal`: a journal whose tags do not match the files stops. `migration-journal.test.ts` runs on the result.
   - `generated`: a generator that exits non-zero stops.
   - `union`: a `.ts` path stops.
   - `identical`: unequal sides stop.

   A table-coverage gate refuses a glob that matches no tracked file.
3. **One command: `./run.sh worktree land <id> --all --me <me>`.** It refuses if the run is inside a lease or the index is staged. It then runs, in order: the picks with resolvers, the declared generators for touched inputs (one commit), the accept command named in the commits' trailers or a `Land-Check:` trailer (for example `npm run ci -- --narrow`), `--ticks --run`, `--review-commit`, and `gc --write --id`. It prints one rc line per step and stops at the first red. land.sh then has no remaining job.

## 3. Migration numbers for parallel writers

Renumbering at landing is the authoritative mechanism. It needs no coordination, and a writer adds the next number its own lease shows. The `drizzle-journal` resolver, run on a pick in `private/account`:

1. If the pick adds `drizzle/NNNN_slug.sql` and HEAD already has number NNNN, rename the file to max(HEAD)+1.
2. Rewrite the journal entry (`tag`, `idx`, `when` > last).
3. Rewrite any reference to the old tag in `tests/**` and `scripts/**`. Some tests name migration files, for example `tests/integration/migration-0082-*.test.ts`.
4. Amend nothing: the pick commit carries the renumber.
5. Run `migration-journal.test.ts` and gate on its result.

Control: a fixture of two leases that both add 0189. The control fails without the resolver.

Hazard to gate: a migration already applied to bench D1 from a lease must never be renumbered. The resolver refuses when the tag appears in the bench applied-migrations record, if one exists, and otherwise refuses with a note.

A reservation verb (`./run.sh worktree migration-reserve <slug>`, a ledger under `.git/rediacc-worktrees/`) is optional. It gives writers stable names in their briefs, but the renumber step is still needed for anything unreserved. Ship renumbering first.

## 4. Hooks: what fires wrongly or costs a retry, and how the hook should drive

- **Wrong today:**
  - `artifacts.py` refuses lease commits over generated outputs that landing discards (item 4).
  - `block_lease_boundary` refuses the lead's own `merge --ff-only` into a lease, which has no sanctioned substitute (item 3).
  - `V_WORKTREE_UNLANDED` and CLAUDE.md describe a print-only `land` (item 1).
  - `--lease` admits a double lease (item 8).
- **Retry costs:** plan-render, doc-region and gates-lock staleness at commit (item 9), and review records left behind by a pick sequence (item 10).
- **Make the hook drive the steps.**
  - The UNLANDED LEASE block prints, per lease, `./run.sh worktree land <id> --all --me <me>`, already filled in, together with the lease's commit count and its resolver classes predicted from `git diff --name-only`.
  - SubagentStop, on a writer whose lease holds commits, appends the same line to the lead's context.
  - The post-bash review hook skips the "records ride the next commit" note while the sequencer runs, because `--all` commits them.
  - The pre-bash guard points a raw `git cherry-pick` of lease shas in the main checkout at `land --all`. This is advisory, not a refusal.

## 5. Ranked by time saved per landing

| Rank | Fix | Estimated saving per landing | Packaging |
|---|---|---|---|
| 1 | Resolver table (merge drivers) plus `land --all` (picks, generate, check, ticks, review-commit, gc) | 5-15 min plus a manual conflict | PLAN cluster |
| 2 | Generated outputs landing-owned in leases, plus `worktree commit` lease verb (items 4, 6, 9) | 1-2 writer resumes, about 10 min | PLAN cluster |
| 3 | Drizzle renumber resolver with its control | 5-10 min whenever two writers add migrations | PLAN cluster |
| 4 | `worktree refresh <id>`, plus a lease-cut refusal on a moved gitlink (item 3) | a respawn, 10-20 min when it hits | PLAN cluster |
| 5 | UNLANDED LEASE message and CLAUDE.md name `--run` / `--all` | prevents the land.sh detour | inline |
| 6 | `--add --id-only`, `#`-free warning, `--lease` double-lease refusal | 1 mis-lease | inline |
| 7 | `worklist.py --plan-boxes <plan>` | a few minutes per writer | inline |
| 8 | `merge.conflictStyle=zdiff3` in setup | an occasional manual take | inline |

Plan-sized cluster (one plan, `Owns:` `.ci/rediacc_ci/dev/worktree_land_run.py`, `worktree_lease.py`, `.ci/config/land-resolvers.json` or `.gitattributes`, `.claude/rediacc_hooks/git/artifacts.py`, `.ci/rediacc_ci/setup/githooks.py`, and the tests): ranks 1-4. Inline: ranks 5-8.
