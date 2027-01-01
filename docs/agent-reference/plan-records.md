# Plan records: the grammar of a compacted plan

A plan in `agent/` is compacted rather than deleted. The file keeps its path, so every citation of it still resolves, and its full text moves into a git BLOB that the record points at. What is left behind is a RECORD: a short, fixed-shape document a future session can read in one screen and verify against the tree.

This page is the grammar. It is the reference for anyone writing one by hand, reviewing one in a diff, or changing `--plan-compact`.

## Why a blob and not a commit

This repository merges with `gh pr merge --rebase`, so a commit sha recorded on a branch is rewritten at merge. Measured 2026-09-06: of the commit-shaped tokens already cited in plans, 37 of 71 no longer resolved. A blob id is content-addressed and survives the rebase, which is why `render()` writes `Full-Text-Blob` unconditionally while `Full-Text` (a short sha plus a path, both
of which a rebase can invalidate) is written only when it is known.

To read a record's full text:

    git show <blob>
    git log --find-object=<blob> --all

The second command names the commit the blob arrived in, which is the part a plain `git show` cannot tell you.

## The two statuses

`compacted` is a finished plan: every box is attested. `parked` is a plan whose TEXT is compacted but whose work is not done, so it stays on the housekeeping clock on purpose. A parked record is not a quieter way of finishing something.

## Decided, not done: a finished Status with a `Ruling:`

A plan whose open boxes the operator DECIDED will not be done closes like any other plan (`Status: superseded` or `abandoned`, then `check:ci-plan-folders --move` into `_done/`), with one extra header line naming the decision:

    Ruling: #d9785655
    Ruling: "<the operator's words>" in docs/ci-overhaul/04-decisions.md

Every reference on the line must re-resolve on every run: a `#<id>` must be a CLOSED item in the committed worklist store (not `[?]`, not open, not tombstoned), and a quote must occur, whitespace-normalised, in the named non-plan file. `check:ci-plan-boxes` G-A3 refuses a finished Status over open boxes without such a line, and the Stop hook reports the same plan until it has one. Under a resolving ruling the boxes leave every count, and the `_done/` sweeper may later delete the file without G-A1 or G-A5 reading it as a lost box.

The gate proves that a closed decision exists, not that it says what the header claims, so the header should quote the decision. `parked` is not this state: its boxes stay on every clock.

## The grammar

The table below is GENERATED from `.claude/hooks/stop/wl_planrec.py` by `npx tsx scripts/gen/gen-docs.ts --write`, and `check:ci-doc-region-parity` fails when the committed bytes and the code disagree. Do not hand-edit between the markers.

It is generated for one specific reason. A grammar that lives in code and is ALSO typed into prose has two copies, and the prose copy is the one nobody re-derives: this repository has already shipped a document telling readers there were "254 fast gates" against a live 312, and a `.dead-bash-allowlist` that said "the 17 gate scripts" against 131. Both were true when written. A
record grammar decays the same way, and the reader who inherits the stale copy is a session hand-writing a record that the gate will then refuse.

Order in the table is the order the renderer emits, NOT alphabetical, because order is part of the grammar: the header block must land inside the header window or `wl_checks.plan_records` cannot see the `Status:` line, and the whole file then reads as an ordinary plan with an unparseable header. That is worse than not compacting it, because it stays on the housekeeping clock while
LOOKING like a record.

<!-- >>> gen-docs: plan-record-grammar -->
<!-- Generated from wl_planrec.py. Hand-edits are reverted by `gen-docs --write` and reported by check:ci-doc-region-parity. -->

Scans: the record grammar in .claude/hooks/stop/wl_planrec.py: its bounds, header fields, sections, trailer keys and annotation lines.

| Element | Kind | Rule | Read from |
|---|---|---|---|
| `Status values` | bound | `compacted` or `parked` | `RECORD_STATES` |
| `header window` | bound | first `10` lines | `HEADER_LINES` |
| `record size` | bound | `6 * 1024`, override `WORKLIST_RECORD_MAX_BYTES` | `RECORD_MAX_BYTES` |
| `per box` | bound | `160`, override `WORKLIST_RECORD_PER_BOX_BYTES` | `RECORD_PER_BOX_BYTES` |
| `blob ratio` | bound | `2`, override `WORKLIST_RECORD_BLOB_RATIO` | `BLOB_RATIO` |
| `Status` | header field | always, in HEADER_FIELD_KEYS | `render()` |
| `Owner` | header field | optional, in HEADER_FIELD_KEYS | `render()` |
| `Full-Text` | header field | optional, in HEADER_FIELD_KEYS | `render()` |
| `Full-Text-Blob` | header field | always, in HEADER_FIELD_KEYS | `render()` |
| `Record-Sig` | header field | always, in HEADER_FIELD_KEYS | `render()` |
| `Depends-On` | header field | optional, in HEADER_FIELD_KEYS | `render()` |
| `Priority` | header field | optional, in HEADER_FIELD_KEYS | `render()` |
| `Concurrency` | header field | optional, in HEADER_FIELD_KEYS | `render()` |
| `Owns` | header field | optional, in HEADER_FIELD_KEYS | `render()` |
| `Compacted-At` | header field | accepted in the header block; `render()` writes it in the `## Record` trailer | `HEADER_FIELD_KEYS` |
| `Compacted-By` | header field | accepted in the header block; `render()` writes it in the `## Record` trailer | `HEADER_FIELD_KEYS` |
| `Extends` | header field | accepted when parsing, never written by `render()` | `HEADER_FIELD_KEYS` |
| `Related` | header field | accepted when parsing, never written by `render()` | `HEADER_FIELD_KEYS` |
| `Supersedes` | header field | accepted when parsing, never written by `render()` | `HEADER_FIELD_KEYS` |
| `## Why` | section | authored; an empty one renders as `<FILL: ...>` | `PROSE_SECTIONS` |
| `## Outcome` | section | authored; an empty one renders as `<FILL: ...>` | `PROSE_SECTIONS` |
| `## Lessons` | section | authored; an empty one renders as `<FILL: ...>` | `PROSE_SECTIONS` |
| `## Boxes` | section | generated by `render()`, never authored | `render()` |
| `## Record` | section | generated by `render()`, never authored | `render()` |
| `## History` | section | generated by `render()`, never authored | `render()` |
| `Record-Kind` | `## Record` trailer | written when set, omitted when empty | `render()` |
| `Prior-Status` | `## Record` trailer | written when set, omitted when empty | `render()` |
| `Compacted-By` | `## Record` trailer | written when set, omitted when empty | `render()` |
| `Compacted-At` | `## Record` trailer | written when set, omitted when empty | `render()` |
| `Boxes` | `## Record` trailer | written when set, omitted when empty | `render()` |
| `Epics` | `## Record` trailer | written when set, omitted when empty | `render()` |
| `Touched` | `## Record` trailer | written when set, omitted when empty | `render()` |
| `Gates` | `## Record` trailer | written when set, omitted when empty | `render()` |
| `Why-Source` | `## Record` trailer | written when set, omitted when empty | `render()` |
| `Read-History` | `## Record` trailer | written when set, omitted when empty | `render()` |
| `RECORD_LINE_RE` | line pattern | `^ {4}\(record\) sig=([0-9a-f]{8}) done=([0-9a-f]{9}\|open\|abandoned)[ \t]*$` | `RECORD_LINE_RE` |
| `TICK_LINE_RE` | line pattern | `^ {4}\(ticked\) ` | `TICK_LINE_RE` |
| `BOX_LINE_RE` | line pattern | `^\s*[-*+]\s+\[([ xX?>])\]\s+(\S.*)$` | `BOX_LINE_RE` |

38 row(s). Generated by `npx tsx scripts/gen/gen-docs.ts --write`; do not hand-edit.

<!-- <<< gen-docs -->

## What the table cannot tell you

Three things, all of which the code enforces and none of which is a row:

1. **`Record-Sig` covers the SPINE, not the prose, and the difference is deliberate.**
`record_sig()` hashes the status, both halves of the pointer, and every box line with its signature and its `done=` value. So a swapped blob, a downgraded status, a re-worded box or a forged `done=` all move it. `## Why`, `## Outcome`, `## Lessons`, `## Record` and `## History` are NOT covered: prose has to stay correctable, and a signature that broke on every appended history line
is a signature everyone learns to ignore.
2. **`done=` is proved against `.ci/config/plan-boxes.json`'s HISTORY, never against the plan
file's own.** A box line that says a thing was finished is a CLAIM; the ledger is the evidence. This is why the `(record)` line is an attestation and the `(ticked)` line beside it is only a note.
3. **The size budget has a floor as well as a ceiling.** The record is capped, and the blob it
points at must be at least the blob ratio times the record's size. That second half is anti-vacuity, not style: a "record" that is as long as what it replaced has compacted nothing, and one pointing at a blob smaller than itself is pointing at the wrong object.

## Where the rest of it lives

- `.claude/hooks/stop/wl_planrec.py` is the implementation: `parse`, `derive`, `render`,
`record_sig`, `launder`, `render_index`.
- `agent/INDEX.md` is the generated index of every record, one row per plan.
- `.ci/config/plan-boxes.json` is the committed second reading of every plan's boxes.
- `docs/agent-reference/TRAPS.md` carries the two record traps: a derived title falling back to
a slug, and a stale `Status:` header being a claim rather than evidence.

## Plan verbs: registering a plan and ticking a box found done

`worklist.py --plan-new <me> <agent/plans/PLAN-x.md> [--write]` registers a new plan in one call. It stages the file with `git add -- <rel>` (never a commit), writes the plan's `.ci/config/plan-boxes.json` row through `ledger_row` and `merge_ledger`, then runs `refresh_index`, which rewrites `agent/INDEX.md` and the generated section of `agent/plans/QUEUE.md`.
Staging comes first because the ledger scan and the index read tracked plans only (#0b93d454). `## Promoted` is never written.
Every refusal is decided before the first write: a path that is not `agent/plans/PLAN-<slug>.md` or a missing file, a header without `Status`, `Owner`, `First-Seen`, `Depends-On`, `Priority`, `Concurrency` and `Owns` (or one whose value does not parse), a plan with no box, and a plan the ledger already carries, which is pointed to `--plan-tick`.
With only `<me>` it lists the plans under `agent/plans/` that have no ledger row. The success line prints the one `git commit -F <msg> -- <paths>` that carries the plan, the ledger, the index and the queue together.

`worklist.py --plan-tick <me> <plan> <box> <evidence...> --investigate present <kind>:<token> <kind>:<token>... [--write]` closes a box whose work is already in the tree in one call instead of two. It builds the investigation row through `plan_investigate`, with the tick evidence as the note (so the evidence must clear the 40-character `INV_NOTE_MIN`), and passes it to `plan_tick` as `inv_row` in place of the ledger lookup.
Nothing is written until both halves pass; the writes then go investigation row, plan, ledger, index. Only `present` is accepted, because only `present` licenses an immediate tick (Clause 1 already exempts it), and a `present` row exempts the tick from the dependency gate the same way.
`absent` and `partial` are refused with the `--plan-investigate` line to run first, and an unresolvable pointer refuses the whole call; in every refusal the plan, the ledger and `agent/ledgers/plan-investigation.jsonl` stay byte-identical.

## Box progress: clause maps, landed halves and the audit

A box with a code half and a live half is split without touching its line (agent/plans/PLAN-tick-tracking.md Design 3). The split lives in `agent/ledgers/plan-box-progress.jsonl`, a sibling of the investigation ledger, never in it: a late row there becomes the latest row, and Clause 1 then refuses the honest tick that cites the code commit. No plan byte changes, so G-A0, G-A1 and check:ci-plan-record hold by construction.

The ledger has two row kinds, both appended under a TMPDIR flock by `.claude/hooks/stop/wl_planbox.py` and deduped on every field but `at` and `by`:

- `define` `{plan, sig, clauses: [{id, half: code|live|operator, text}]}`, written by `worklist.py --box-clauses <me> <plan> <sig> "C1 [code] <text>" "C2 [live] <text>" --write` for an open box only. The latest `define` row is the box's clause map; a `Plan-Box:` trailer may name only its clause ids, and a box with no map takes `clauses=all`.
- `progress` `{plan, sig, clause, state: landed|proved|live-owed, ref}`, written by `./run.sh worktree land <id> --ticks --run` (landed), by `worklist.py --box-progress <me> ... --write`, and by `worklist.py --lease <me> <id> release` when the released item names a box whose code landed and whose live half is unproved (live-owed).

`worklist.py --box-audit <me> [plan] [--sha <list>] [--live-owed] [--mixed-unsplit]` (`.claude/hooks/stop/wl_boxaudit.py`) gives each open box one verdict from five sources: landed `Plan-Box:` trailers since the merge-base, captured reports' TICK lines (lease shas mapped by the `-x` line), VERIFIED live-proof rows taken on the landed code, the latest investigation row, and this ledger. The verdicts, first match wins: `tickable-now` (with the ready `--plan-tick` line), `stale-investigation`, `live-owed`, `linked`, `untouched`. `--mixed-unsplit` exits 1 while a box has landed work and no clause map. The Stop hook's `plan-box-owed` check blocks when a box has stood `LANDED-AWAITING-TICK` for 2 stops, and a STATE.md write must carry an `## Owed ticks` section while a plan the session owns has a tickable-now or live-owed box.

A writer's TICK lines reach the plan through a queue rather than by hand. The SubagentStop hook (`.claude/hooks/stop/wl_report.py --subagent-stop`) appends each `present` or `done` TICK row with nothing owed to the gitignored `.claude/hooks/context/state/<me8>-pending-ticks.jsonl`, append-only with an `applied` event per retired row. `worklist.py --apply-ticks <me> [--write]` takes each row whose lease commits are reachable from HEAD (ancestry or the `-x` line, console or submodule), or that named none. For each it runs `--plan-investigate ... present` when the box has no investigation row, then `--plan-tick`, each as its own process so its refusal and exit code stand. A refused row is kept and the verb exits 1. The same hook logs every invocation to `<me8>-subagent-stop.jsonl` and returns `decision: block` (at most twice per agent) when an agent stops on an API error with `stop_hook_active` false. Because the event was measured NOT to fire for one API-error death (2026-11-19, no index row for that agent while its siblings had `src: hook` rows), the Stop hook's `resume-dead-agent` check (`.claude/hooks/stop/wl_roster_resume.py`) is the load-bearing half: it names each lead agent whose transcript ends in an API error, or whose task-notification failed on one, with its `RESUME: SendMessage to=<agent id>` line until that SendMessage appears.

## Lease bindings and the box judge

`wl_boxaudit.bindings` (agent/plans/PLAN-box-lease-binding.md D1) reads, per open box, the lease records and the `Plan-Box:` trailers. The first state that matches wins:

| State | What it means | What happens to the box |
|---|---|---|
| `IN-FLIGHT` | an unlanded lease commit names it, or a live, dirty or held lease declares it | not ready: land the lease |
| `LANDED-AWAITING-TICK` | a landed commit names it and no investigation row was taken at or after it | not ready: judge it |
| `JUDGED-PARTIAL` | the newest row is `partial` and was taken after the landed commits | ready again for a code remainder, held for any other owed kind |

A lease records its boxes at the cut (`./run.sh worktree lease --box <PLAN-file>.md#<sig8>`), through `./run.sh worktree bind <id> --box ...`, and from each commit's trailer. A writer spawn whose brief names an `IN-FLIGHT` or `LANDED-AWAITING-TICK` box is refused by `block_plan_concurrency`.

`worklist.py --box-judge <me> [<plan> <sig> | --landed | --lease <id>] [--write]` reads a landed box against its diff and its Accept results and writes the verdict through the existing verbs: `tick` is one `--plan-tick ... --investigate present`, `partial` is progress rows and a `partial` row, `not-done` is an `absent` row and one worklist item. An unjudged box stays as it is. `land --all` and `land --batch` run it as their `judge` step, and that step is the only one that ticks.

## Contingency boxes: `Trigger:`

A box that is done only if a condition holds carries the condition on an indented sub-line, never on the box line, so its signature does not change:

    Trigger: N1's loopback bound exceeds 2.5% after N2

`worklist.py --box-trigger <me> <plan> <sig> <fired|not-fired> <kind>:<token>... -- <note> --write` appends a `trigger` row to `agent/ledgers/plan-box-progress.jsonl`; the pointer (the deciding box's tick or a file line) must resolve, and the newest row wins.

| Recorded | Ready file and survey |
|---|---|
| nothing | held, `CONTINGENT` |
| `fired` | ready; `OPERATOR` when the box line or the condition names a ruling |
| `not-fired` | `PRESENT`: the lead ticks it with the measurement and no commit |

The Stop hook's `contingency-verdict-due` check asks for the verdict once every box the condition names is ticked and no row exists. `check:ci-plan-live-proof` prints an advisory for an open box that reads as conditional and has no `Trigger:` sub-line.

## Ticking everything proven at once

`worklist.py --tick-proven <me> [--plan <file>]... [--write] [--all]` (`.claude/hooks/stop/wl_tickproven.py`, operator ruling 2026-12-04) ticks every open box whose evidence already exists, so nothing proven stays unticked.
A box is proven by a commit HEAD reaches (a submodule commit counts once a console commit moves the gitlink to it) carrying its `Plan-Box:` trailer with `clauses=all`, or every id of its clause map, with each backticked Accept command followed by `rc 0` recorded rc 0 in a landed message of the box.
A VERIFIED live-proof row for the box whose head is an ancestor of HEAD and descends from every landed commit of the box also proves it. An `LP-` box, an `Accept: live-proof` line or an unproved live clause never takes the code route, and a `partial` investigation row taken on the landed code outranks the trailer.
Each tick runs the verbs' own checks: the dependency gate, `plan_investigate` with `present` when the box has no live row, and `plan_tick`, so a dry run's `WOULD` line is one the write accepts.
`--write` writes the rows, the plans and `.ci/config/plan-boxes.json`, refreshes `agent/INDEX.md` once and commits every file it changed in ONE commit by path, with an evidence line per box. Without it each other box prints its `SKIP` reason: `partial clauses`, `live run not verified`, `accept never run`, `no green accept` or `refused`; `--all` adds the `nothing landed` ones.
The batch landing and the live proof cycle call `tick_proven(root, me, plans=None, write=False, accepts=None)` as their last step; `accepts` carries the `{plan, sig, command, rc}` rows of the accept commands the caller just ran.

## Live proof: a plan that touches a deployable surface

A plan whose `Owns:` globs hit a deployable surface closes only on a live receipt from bench or hostinger. The design is `agent/plans/PLAN-tested-on-bench.md`; the surface map is `.ci/config/proof-tiers.json`, read through `.ci/rediacc_ci/proof/surfaces.py`. Deploy tooling and proof tooling are not surfaces. A plan is a **required plan** when its `Owns:` globs hit at least one mapped surface; a plan owning only tooling is not required, so it owes no `Live-Proof:` line, and a `none` line it writes anyway still has to cite a ruling.

**The header.** One anchored line inside the first 12 lines of the plan file (`X_HEADER_LINES` in `wl_plandeps.py`, the window `Owns:` and `Concurrency:` share), parsed by `parse_live_proof` in `.claude/hooks/stop/wl_plandeps.py` (the same parser serves the pre-edit guard and the gate), in one of two forms:

- `Live-Proof: bench|hostinger[, <target>...] -- <reason>` declares the targets. The reason needs at least 12 characters. `edge` and `stable` are refused by name.
- `Live-Proof: none -- <reason>` is the opt-out. The reason must cite a ruling, either a closed worklist item (`#<id>`) or a committed operator quote (`"<quote>" in <path>`), resolved by `resolve_live_proof_waiver`. A `none` with no resolvable citation is refused.

Every touched surface must be covered by one declared target that the surface admits (`surfaces.<name>.live` in the map). The VM tier and the live tier do not substitute for each other.

**The box.** A plan that declares targets carries one `LP-<target> [live]` box per target, each with an `Accept: live-proof <target> <check-id> [args]` sub-line. The box closes only when a VERIFIED receipt row matches its plan, box signature, target and Accept line.

**The verb.** `PYTHONPATH=.ci python3 -m rediacc_ci.ops.live_proof record --plan <rel> --box <sig> --target bench|hostinger --check <id> [--write]` runs one registry check (`tiers.live.checks`, a fixed argv with no free arguments) and, with `--write`, appends the row to the committed ledger `agent/ledgers/live-proof.jsonl`. A dry run is the default, only a VERIFIED row is written, and a FAILED or NOT_VERIFIED run keeps its log in `.ci/cache/live-proof/` and writes nothing. There is no retroactive mode: every receipt is a fresh run. `--vm-waived ASKED:<YYYY-MM-DDTHH:MM>Z` (also on `worklist.py --live-proof`) lets a run with no admitting VM receipt go on when that minute matches an operator answer in the transcript, and records `ladder.waived`, which `check:ci-plan-live-proof` prints as `OWED-VM` until a VERIFIED `vm:check` receipt covers that tree or a descendant. `verify [--plan <rel>]` re-judges the ledger locally with `proof.live_tier.validate_row`. Exit codes are in `.ci/rediacc_ci/ops/live_proof.py`: 0 VERIFIED, 1 FAILED or NOT_VERIFIED, 2 a request the registry or the plan refuses.

**The agent verb.** `worklist.py --live-proof <me> <plan> <LP-box-sig> [--write] [--tick]` reads the box's Accept line through `live_tier.accept_of`, runs the recorder above as a subprocess, and with `--tick` closes the box through the `--plan-tick` path once the VERIFIED row it named reads back from the ledger. The evidence line is `live-proof <id> <target> <check> rc=<rc> v=<version>`. With no plan it lists the open LP boxes. The logic is `.claude/hooks/stop/wl_liveproof.py`. It never commits, so the ledger row, the plan and `.ci/config/plan-boxes.json` ride one commit.

**The ledger is recorder-only.** `block_guarded_path_edit` (pre-edit, its ledger row) and `block_live_proof_ledger_shell_write` (pre-bash) refuse every hand write to `agent/ledgers/live-proof.jsonl`, because LP5's id hash alone would pass a hand-written row. The recorder keeps the run's log in `.ci/cache/live-proof/<id>.log`, and `validate_row` re-reads it when present and refuses a digest that differs from `check.log_sha256`.

**The receipt.** The envelope is shared by both tiers (`.ci/rediacc_ci/proof/receipt.py`): `tier`, `schema`, `status`, `tree`, `head`, `dirty`, `inputs`, `surfaces`, `submodules` and `renet`. The live body (`.ci/rediacc_ci/proof/live_tier.py`, schema 1) adds `id`, `at`, `by`, `plan`, `box`, `target`, `region`, `deploy` (`surface`, `worker`, `version_id`, `source`, `deployed_head`, `confirmed_live`), `check` (`id`, `args`, `argv`, `rc`, `duration_s`, `log_sha256`, `tail`) and `ladder` (`vm`). The `id` is `lp-` plus 12 hex of the row's hash. Deploy identity is read and confirmed live, never believed: bench through the version `deploy_bench` recorded and wrangler's 100% report, hostinger through the remote renet hash matching the local build's sha256.

**The argv is judged at the row's own tree.** `check.argv` is the expansion of the registry check, and that expansion reads three files: `tiers.live` in `.ci/config/proof-tiers.json`, `.ci/config/well-known.env` (each target's `origin_wk`) and `regions.json` (a regional bench). `validate_row` reads all three from the row's `tree` with `git show` (the head successor's tree when a rebase took the row's tree) and refuses an argv that was not that registry's argv. A later commit that moves an origin or a step (PLAN-multi-region-bench M1 moved `WK_BENCH_ORIGIN` to bench-eu) therefore leaves past receipts valid, and a forged argv still fails at its own tree. A tree that lacks a file the expansion needs (regions.json only for a regional bench), or holds one that does not parse, refuses the row naming the file. The check's id, surfaces and deploy kind are still judged against today's registry. Without a repository root (the pure judge) the argv is judged against the checkout's registry.

**The ladder.** For a row surface with a VM phase (renet, cli-remote, account) the recorder first requires `vm_tier.admit` to admit the head tree, so a VERIFIED `npm run vm:check -- --changed` receipt on the same tree comes before any live run, and the row records its run id in `ladder.vm`. CI cannot read the VM cache, so this is a recorder refusal and not a gate rule. The recorder also applies `receipt.identity_refusal` (dirty-tree, checkout-mismatch, modified-checkout, build-mismatch, modified-build, not-live) and refuses a secret shape in the row.

**The LP rules.** LP1 (a required plan has no valid `Live-Proof:` line) and LP2 (a `none` whose ruling does not resolve) are implemented in `wl_plandeps.live_proof_findings`, which the pre-edit guard `block_plan_without_depends` shares. The gate `npm run check:ci-plan-live-proof` (`.ci/scripts/quality/check_plan_live_proof.py`, lane `quality-branch`) judges all seven, LP2 also covering a declared target no touched surface admits and a touched surface left uncovered: LP3 (a missing or Accept-less `LP-<target>` box), LP4 (an LP box ticked with no matching VERIFIED, clean receipt), LP5 (an invalid receipt: head not an ancestor of the tick, a `Plan-Box:` commit of the box or its plan that the row's head lacks (the snapshot rule below; a changed digest is only the advisory `STALE-BY`), an argv that was not the registry's argv at the row's own tree, deploy not at head or not confirmed live, bad version id or row id, secret shape), LP6 (a required plan finished without a valid receipt per target) and LP7 (vacuity: an empty map, zero required plans, an unregistered check id). LP4 to LP6 judge only transitions committed after `tiers.live.baseline_at` in `.ci/config/proof-tiers.json`. Zero parsed plans is CANNOT RUN (exit 77), never green.

**The snapshot rule (LP5) and `--ledger-root`.** A live run may happen in the proof tree, a detached sibling frozen at one snapshot of the development tip, while writers keep landing. `live_proof record --ledger-root <main checkout> --write` run there appends the VERIFIED row to the main checkout's `agent/ledgers/live-proof.jsonl` under the ledger lock, and the row's `tree` and `head` are the snapshot's. LP5 admits that row for a box when the row's head is an ancestor of the ticking commit and contains every commit on the branch that carries a `Plan-Box: <plan>#<sig8>` trailer for the box, or for its plan when the box has none of its own. A plan with no such commit up to the tick has no snapshot set, and its changed digest is the same advisory, worded as a warning (operator ruling ASKED:2026-12-20T06:00Z); only a trailer read that fails keeps the strict digest rule. When the surface digest at the tick differs from the row's, the gate prints the advisory `STALE-BY <n>` (n counts the surface-touching commits between the row's head and the tick) and does not fail. The advisory is bounded by the handover: `npm run check:ci-plan-live-proof -- --handover` judges HEAD as the handed-over head and exits 1 while a ticked LP box's newest row is `STALE-BY` and no VERIFIED, clean, rc 0 row of the same target and check sits at the handed-over head or a descendant that leaves the row's surfaces untouched. `/r-land` names it in its finish condition, so the landing tree re-proves the whole branch once, in one batch cycle at the PR head, before the merge.

## Local first: a box that waits on GitHub

Operator ruling R2 of 2026-11-11 (`agent/plans/PLAN-local-first-delivery.md` Design L): "The planner should really find no way to test/deploy locally to go with github." A plan box is proved from this machine first, and waits on a GitHub run only when no local path exists, saying why.

**The local routes.** `.ci/config/proof-tiers.json` names them in `tiers.live.local_runners` (`vm-check`, `hostinger`, `e2e-local`, `bench-cli`, `deploy-bench`, `d1-migrations`, `deploy-proxy-bench`, `www-local`, `enterprise-bench`, each with its commands), and every surface lists the ones that prove it in `surfaces.<name>.local`. `rediacc_ci.proof.surfaces` refuses a surface with no local route.

**The phrases.** `tiers.live.github_waits` is the one list of words that mark a GitHub wait ("released", "after the merge", "CD", "nightly", "preview deploy", "CI run", "ct-tests run", "run id", "ci-trace", "PR CI", "PR head", "post-merge", "pushed branch"). A phrase matches as a whole word; one with a capital letter matches case-sensitively, so `CD` never matches the shell's `cd`.

**The two tags.** An OPEN box whose text (its line and its continuation lines) names a phrase carries one of these, on the box line or in an indented `(corrected ...)` line under it, so the box line itself can stay byte-identical:

    GitHub-only: <CD|CI parity|native-runner|soak|preview> -- <why no local path, 20+ chars>
    Local-route: <runner>[, <runner>...] -- <how the branch proves it, 20+ chars>

`GitHub-only:` keeps the wait and names its kind: `CD` (only the release pipeline deploys it), `CI parity` (the proof is that CI agrees), `native-runner` (a platform no local machine has), `soak` (calendar time on a released channel) or `preview` (a per-PR preview no local deploy reproduces). `Local-route:` moves the box onto local runners, each an id of `tiers.live.local_runners`. A tag inside a later `(corrected ...)` line supersedes an earlier one, and the value of a tag is not searched for phrases.

**A corrected command.** A box whose text names a command form the CLI no longer takes is corrected by an indented `(corrected ASKED:<YYYY-MM-DDTHH:MM>Z) <form>` sub-line, the form in backticks. `check:cli-examples` skips the superseded box (its line and continuation lines) and validates the corrected form instead (`scripts/lib/corrected-box.ts`); a `(corrected ...)` tag without `ASKED:<minute>Z` skips nothing.

**The `Needs:` sub-line.** What a box waits for before it can start, as a third sub-line beside the two tags (`agent/plans/PLAN-push-decoupling.md` Design 3). It sits on an indented line under the box, or inside an indented `(corrected ...)` line, never on the box line, whose first 120 normalized characters are the box signature:

    Needs: none|bench-deploy|verified-vmcheck|pushed-head

`none` is provable from a lease or the main checkout as it stands, with no receipt and no push. `bench-deploy` needs the branch's code on bench, `verified-vmcheck` a VERIFIED vm:check receipt on the tree, and `pushed-head` the branch tip on origin. A later line supersedes an earlier one, and the value is not searched for phrases.

**The derivation.** A box with no `Needs:` line takes the value its valid tag implies (`GitHubWait.derived_needs`). A `GitHub-only:` tag of any kind derives `pushed-head`. A `Local-route:` correction derives the most demanding class among its runners (`wl_plandeps.RUNNER_NEEDS`, which holds every `tiers.live.local_runners` id): `deploy-bench`, `bench-cli`, `d1-migrations`, `deploy-proxy-bench` and `enterprise-bench` give `bench-deploy`; `vm-check`, `hostinger` and `e2e-local` give `verified-vmcheck`; `www-local` gives `none`. A box with neither a line nor a tag is `none`.

**Readiness.** `wl_boxready.ready_boxes`, the reading behind the Stop hook's IDLE CAPACITY block, holds a `[writer]` box by its value. A `none` box is ready on an unpushed tree with no receipt. A `verified-vmcheck` box is held until `rediacc_ci.proof.vm_tier.admit` admits HEAD's tree. A `bench-deploy` box is held until a clean `.ci/cache/live-deploys/bench-<region>.json` record carries HEAD's tree or its `private/account` pointer, and a `pushed-head` box until HEAD is on its upstream.

**The rule.** LP8 (`wl_plandeps.github_wait_findings`) refuses an open box that names a phrase and carries neither tag, and any malformed tag (an unknown kind, an unknown runner, a why under 20 characters). It also refuses a malformed `Needs:` line: an unknown value, a value on the box line, or a stated value that differs from the one a valid tag derives. A ticked box is history and is not judged. `npm run check:ci-plan-live-proof` judges every live plan, and `LP8_ENFORCED` is True (`.ci/scripts/quality/check_plan_live_proof.py`) since box L4 of PLAN-local-first-delivery landed, so each finding fails the gate. `wl_plandeps.github_wait_introduced` is the pre-edit reading: the LP8 findings an edit adds.

**Survey routing.** `/r-writers` reads an untagged GitHub wait as LIVE (run it now on a local route; LIVE-BENCH when it names edge or stable), a `Local-route:` box as LIVE on its runners, and a `GitHub-only:` box by its kind: TIME for `soak`, GITHUB for every other kind. It records each box's `Needs:` value beside its group and starts every `none` box in the wave without waiting for a landing, a receipt or a push.

**Round cadence and seeds.** Each `/r-writers` round starts with `worklist.py --writers-now-survey <me> <survey path>` (the compiler, below; the older `--writers-now-start <me> <survey path>` records a round whose survey an agent writes), which appends one row to `agent/ledgers/writers-now-rounds.jsonl` and writes the round's self-review seeds beside the survey (`<survey stem>-seeds.md`): the open items this session added or updated since its previous round, the `BLOCKED_BY:` items whose blockers all closed, the per-commit review findings still open, and the "owed", "outside Owns" and "for the lead" lines of its captured sub-agent reports (`wl_writersnow.collect_seeds`). The survey classes every seed beside the plan boxes, so a repeat round sees work that only the reports and the worklist held. The Stop hook's `writers-now-due` check blocks at effort `on` while this session has no counting round in the last 20 minutes and a Promoted plan has an open box, and whatever the clock says it orders a REFILL from the current survey while the roster counts fewer than 12 live writers (`wl_writersnow.CAPACITY_FLOOR`) and the survey still holds unstaffed startable clusters; it stands down in the landing tree and the merge phase, and never reaches a peer session, whose stop runs no check (operator ruling R61: the Stop hook drives only the development master and the landing tree's session; `worklist.py --master-set <me>` claims the master role). Ahead of both it orders STAFF RUNNERS for each live target (bench, hostinger, vm, prod) whose startable boxes no `runner:<target>` item staffs and no `runner-hold:<target>` item holds (an `until:` clause not yet resolved, or a prose hold updated in the last 120 minutes), and a held cluster whose named blocker boxes have all closed counts as startable again (`.claude/commands/r-writers.md`, *An empty round*).
A ledger row alone is not a round (`wl_writersnow.judge_round`): a round counts once its survey file exists, was last written after the round's start, and differs in content from the previous round's survey, and a round whose survey is still missing counts as in progress for 15 minutes, or up to 180 while a live task naming the survey file is still writing it (surveys measured 21 to 48 minutes on 2026-11-24), then stops. The row records the exact start (`started`) and the previous survey's sha256 (`prev_survey_digest`), `--writers-now-start` refuses a survey path already holding the previous round's survey bytes, and the check's message names why the last round did not count. Those three conditions judge a round an agent surveys; a compiled round is judged by its row, as the next paragraph says.

**The survey compiler and the judgment ledger** (operator ruling ASKED:2026-12-04T05:47Z). `worklist.py --writers-now-survey <me> <survey path> [--dry-run] [<plan word> ...]` compiles the survey with `wl_survey.compile_survey`, so no agent reads the queue. Every open box of the Promoted plans is classed by the first rule that matches, and the rule's name opens the row's evidence cell: a retiring correction line, a `GitHub-only:` tag, `[operator]`, an `LP-<target>` box or a `Local-route:` or target tag, a lease or landed binding (`wl_boxaudit.bindings`), a conditional box, the ready file's hold with each blocker re-resolved, the absence of the files a READY box names, `[lead]`, and UNSURE for a box no rule decides.
The verb writes the survey in the section format `wl_writersnow.parse_survey`, `survey_rows`, `capacity` and `--arm-from-survey` read, with the group token first in each group cell (`CODE (HELD)`, `PRESENT (LANDED-UNTICKED local)`), and beside it `<stem>-seeds.md`, `<stem>-ready.md`, one armed brief draft per held cluster under `<stem>-armed/`, and `<stem>-unsure.jsonl`. It prints the per-class counts, the unstaffed clusters and targets, and the UNSURE rows; `--dry-run` writes the survey and the UNSURE file and records no round, and plan words narrow the round to the Promoted plans whose file name holds one.
The round row carries `compiled: true`, `skip`, `state_sig`, `same_as` and `open_sig`. `state_sig` is a sha256 over the rows (class, rule, blockers, needs, binding), the cluster membership, each target's startable count and runner state, the seed ids and the unjudged UNSURE keys, with no timestamp, HEAD or round id, and the survey embeds it (`wl_writersnow.state_sig_line`). A compiled round counts when its survey file embeds the row's `state_sig`. A round whose `state_sig` equals the previous counting round's, with no free startable cluster, no unstaffed target and no unjudged UNSURE row, is a skip round (`wl_writersnow.round_fields`): it counts while the queue signature equals its `open_sig`, no agent and no writer starts, and at most 9 run in a row (`SKIP_CAP`), after which the verb records a normal round and lists every cached judgment to be judged once more.
Each row of the UNSURE file carries the box block, the candidate classes, the failing check and the ledger key. `worklist.py --survey-judge <me> <unsure file> <plan> <sig> <class> <evidence...>`, or `--from <answers.jsonl>` with one `{"plan","sig","class","evidence"}` object per line, appends the answers to `agent/ledgers/survey-judgments.jsonl` through `wl_survey.append_judgment`, checking every answer before writing any: the row must be one the UNSURE file lists, the class one of `wl_survey.JUDGED_CLASSES`, the evidence at least 12 characters. A ledger row is `plan` (file name, `seed` for a seed), `sig` (the seed id for a seed), `block` (a hash of the box block), `binding` (the binding state), `class`, `evidence`, `by` and `at`; the first four are the key, the last row of a key wins, and the compiler replays the answer until the box block or the binding state changes, which makes the box UNSURE again.
A second run of `--writers-now-survey` onto the same survey path is the round's final write: it reads the seeds of the same window as the first run and renders the judged classes. The judgment ledger is a record and is committed with the round's tick batch.

**Armed seeds and the survey's `## Armed` table.** `wl_writersnow.collect_seeds` puts `armed_seeds(items, session, since)` first: every item of the session whose arm is due (fired, expired or void, not started) with a `fired_at` later than the previous round's start gives one seed of kind `armed`, ahead of the report, item and review seeds, so a hold whose trigger cleared between rounds opens the next round. An arm fired at or before `since` was offered to the previous round and gives none. The source is capped at `KIND_MAX` like the others, and the `more` seed names `worklist.py --armed-list <me>`. The survey's section 10, `## Armed`, holds one row per distinct blocker (`blocker | dependent sigs | trigger | brief draft path`), the trigger cell being the `--when` tokens (`BOX:<plan>#<sig8>`, `NEEDS:<value>`, `NOT-BEFORE:<ISO8601Z>`) separated by whitespace, commas or `AND`. `worklist.py --arm-from-survey <me> <survey.md>` validates every row before writing any, then writes one item, one brief and one arm per row.

## Why a round is shaped the way it is

The measurements behind the rules of `/r-writers`:

- **Live work is staffed in the same wave as code.** On 2026-11-16, 172 of 235 open boxes (73%) were live runs nobody ran, and on 2026-11-27 five rounds in a row closed as "no startable cluster" while no runner worked for six hours.
- **The survey is compiled.** An agent took 21 to 48 minutes to write one (2026-11-24), and on round a0485419 (2026-12-03) it named 6 startable boxes of which 3 were already written, while a stronger model read the same files correctly. That is why the judge runs on the strongest model.
- **A ready box is not held for a shared file or an owed tick.** Three rounds of 2026-12-02 held FP1-FP3, BU1-BU6, PC3 and PC5 for such reasons while `wl_boxready` named them ready.
- **Held clusters are derived again each round.** Rounds r77 to r81 carried the same held tables forward while nothing checked the blockers.
- **A brief is small.** Writers stalled on model responses for 50.8 of 73.2 active hours in one night (2026-11-24), at a median context near 113k tokens.
- **A red gate on the tip is repaired in the main checkout.** From 2026-12-18 to 2026-12-19 open red areas caused 141 of 256 deferrals, while each repair in a lease waited hours for its own landing.
- **The pipeline verdict comes before new writers.** On 2026-12-20 the disk filled up under 163 lease trees while new writers kept starting.
- **Linked leases name each other.** On 2026-12-04 a docs lease landed while the two code leases it described were deferred.
- **The runner token sits in the item's text.** On round r81 an automatic lease line replaced the note that carried `runner:bench`, and the target read as unstaffed.
- **Commit messages stay out of a shared temp directory.** Commit 9226677582 landed with the message of another writer.

## Retention: F3, F3-held and the sweep

`check:ci-plan-folders` F3 fires for a plan in `_done/` or `_removed/` past `terminal_days`, and names `check_plan_folders.py --sweep --write` as the fix. The sweep keeps any plan a tracked file outside `agent/` still cites, because the tombstone would turn each citation dead (`check:ci-plan-citations`). F3 therefore asks the same question before it fires: a past-retention plan with a live citer is an `F3-held` advisory naming the citing `file:line` paths, printed on every run and counted in the success line, and an uncited one stays a fatal F3. A failed citer search is a failure, never "uncited". The same split holds for bindings: a bound plan is F10, not F3.
