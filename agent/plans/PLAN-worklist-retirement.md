# PLAN: retire the worklist backlog safely and stop it piling up again

Status: approved -- ASKED:2026-12-19T10:54Z (operator chose "All of it, one plan" after the read-only sweep and a Fable consult)
Depends-On: no-dep -- every box edits code already on the branch
Owner: d778be9d
First-Seen: 2026-12-19
Updated: 2026-12-19
Priority: P1
Concurrency: exclusive -- one inline implementer edits the worklist store, its CLI and the report fold in order
Owns: agent/plans/PLAN-worklist-retirement.md, .claude/hooks/stop/wl_retire.py, .claude/hooks/stop/wl_store.py, .claude/hooks/stop/wl_cli.py, .claude/hooks/stop/worklist.py, .claude/hooks/stop/wl_reportfold.py, .claude/hooks/stop/wl_spawntrack.py, .claude/rediacc_hooks/tests/test_wl_retire.py, .claude/rediacc_hooks/tests/test_wl_reportfold.py, .claude/rediacc_hooks/tests/test_wl_spawntrack.py, scripts/dev/brief_facts.py, .ci/rediacc_ci/tests/test_dev_brief_facts.py, .claude/commands/brief.md, CLAUDE.md

## Rulings

- ASKED:2026-12-19T10:54Z: all of it as one plan, built inline; the optional backlog reminder row in the Stop hook's effort table (`.claude/config/effort.json`) is left out unless the backlog regrows.
- An item whose text names a possible defect is never retired on provenance alone (an old report, a finished worker); it needs its own sha or file:line.
- A retirement is the store's existing tombstone (`tomb`, state `~`, read as closed by `wl_leasehelp.CLOSED_STATES` and shown as "retired" by `wl_storestatus`), never a tick: a tick cannot be reopened (`wl_cli.py:2795`), a retirement batch can.

## Context

On 2026-12-19 the session's worklist store held 3,082 open items the operator did not know of. A read-only sweep (8 sonnet agents, data under /home/developer/.cache/d778-sweep/) judged them: DONE 887, OBSOLETE 626, DUPLICATE 143, VALID 594 (about 500 a default), UNSURE 809, OPERATOR 23. A Fable consult measured the evidence: 602 of the 626 OBSOLETE rows cite no sha or file:line, 106 cited shas are not ancestors of HEAD, and 148 rows the first tiering called closable name a defect.

Why they piled up: an open item outside the live plan set's epics is only a count in a model-facing line (`wl_store.py:1957` `classify_items`, `worklist_messages.py:3576` `N_PR_SCOPE`); the report fold adds one item per bullet of every agent report (`wl_reportfold.py:281`); spawn-track adds one per writer, and a finished worker's unlease puts the row back to `[ ]` (`wl_cli.py:2957`); `/brief` dumps the whole `--list --open` output (6,186 lines, `scripts/dev/brief_facts.py:768`) and summarises only `[?]` items.

## Boxes

### Phase 1 -- a reversible retire verb and the first retirement run
Wire: none -- agent worklist tooling, nothing ships to a customer

- [x] WR1 [lead] `worklist.py --retire <me> --from <verdicts.jsonl> --batch <id> [--write]` loads the store once, admits each row by a mechanical check per class (DONE with a sha: the sha is an ancestor of HEAD or a `cherry picked from` line names it; DONE with a file:line: the citation resolves; DUPLICATE: the named item or plan box is open and not in this batch; bookkeeping: the worker is not live and nothing of its lease is unlanded), refuses any row whose text names a defect without its own sha or file:line, and writes one `tomb` event per admitted row with `why` (class and evidence) and `batch` in one `append_events` call. Dry run by default, printing admitted and refused counts per class. `--unretire <me> --batch <id>|<item>` returns rows to `[ ]`. Owns: `.claude/hooks/stop/wl_store.py`, `.claude/hooks/stop/wl_cli.py`, `.claude/hooks/stop/worklist.py`, `.claude/rediacc_hooks/tests/test_wl_retire.py`. Accept: `PYTHONPATH=.ci:.claude .ci/cache/toolchain/uv-tools/bin/pytest -q .claude/rediacc_hooks/tests/test_wl_retire.py` rc=0.
    (ticked) 2026-12-19T11:18:59Z by d778be9d: WR1 landed in e1c52069b0: .claude/hooks/stop/wl_retire.py --retire/--unretire with Fold.retired in .claude/hooks/stop/wl_store.py; pytest .claude/rediacc_hooks/tests/test_wl_retire.py rc=0 (7 passed)
- [x] WR2 [lead] Run the retirement: a dry run over the sweep verdicts, then `--write` with batch `sweep-20261219`, recording the admitted and refused counts per class here. Accept: the counts recorded in this plan with the command and its rc.
    (result 2026-12-19T11:19Z) `worklist.py --retire d778be9d --from <the six sweep verdict files> --batch sweep-20261219 --write` rc=0: 3,082 rows read, 977 retired (412 done with a landed sha, 410 bookkeeping of finished writers, runners and rounds, 105 duplicates of an open item or box, 34 done with a resolving file:line, 16 obsolete with their own proof); refused 2,105 (799 UNSURE, 533 VALID, 377 done without proof, 133 leased, 101 obsolete without proof, 95 naming a defect, 35 duplicate of nothing open, 23 OPERATOR, 4 lease tree left, 5 not open). Open rows after: 1,977 plus 133 leased and 2 waiting on the operator.
    (ticked) 2026-12-19T11:19:29Z by d778be9d: WR2: retire batch sweep-20261219 written, 977 rows retired, counts per class at agent/plans/PLAN-worklist-retirement.md:32
    (corrected 2026-12-19, lead d778be9d) the refused count 2,105 is 3,082 minus the 977 retired; the 2,112 open rows read afterwards include 7 items added between the run and the read (review finding 573e75e9.2). The stricter defect and duplicate rules of the follow-up commit reopened 18 of the 977 (5 naming a defect on a file:line only, 13 duplicates of a row judged a duplicate itself) through `worklist.py --unretire`, so batch sweep-20261219 now holds 959.
- [ ] WR3 [lead] Second pass over the rows WR2 refused for naming a defect and the UNSURE rows: one targeted read per row (grep the named symbol, read the cited file range, check the cited sha), each retired only with its own sha or file:line through `--retire`, the rest left open with a one-line note. Accept: the counts of the second batch recorded here.

### Phase 2 -- stop the inflow and show the backlog
Wire: none -- agent worklist and brief tooling, nothing ships to a customer

- [x] WR4 [lead] A finished spawn-tracked writer whose landing records show nothing unlanded has its tracking row retired (class `bookkeeping`) instead of put back to `[ ]` on unlease; a row with unlanded commits stays open as today. Owns: `.claude/hooks/stop/wl_spawntrack.py`, `.claude/hooks/stop/wl_cli.py`, `.claude/rediacc_hooks/tests/test_wl_spawntrack.py`. Accept: `PYTHONPATH=.ci:.claude .ci/cache/toolchain/uv-tools/bin/pytest -q .claude/rediacc_hooks/tests/test_wl_spawntrack.py` rc=0.
    (ticked) 2026-12-19T11:23:09Z by d778be9d: WR4 landed in 11e6e50033: .claude/hooks/stop/wl_reportfold.py retires a finished writer row with nothing unlanded (batch fold-YYYYMMDD); pytest .claude/rediacc_hooks/tests/test_wl_reportfold.py rc=0
    (corrected 2026-12-19, lead d778be9d) WR4 was built in `.claude/hooks/stop/wl_reportfold.py`, where a finished writer's report is read, not in `wl_spawntrack.py`; the accept's test file `.claude/rediacc_hooks/tests/test_wl_spawntrack.py` never existed, and the behaviour is proven by `test_no_unlanded_commit_retires_the_tracking_row` in `.claude/rediacc_hooks/tests/test_wl_reportfold.py` (rc=0, review finding dbab0c32.1).
- [x] WR5 [lead] The report fold adds one item per agent report, with the report's bullets in its note, instead of one item per bullet. Owns: `.claude/hooks/stop/wl_reportfold.py`, `.claude/rediacc_hooks/tests/test_wl_reportfold.py`. Accept: `PYTHONPATH=.ci:.claude .ci/cache/toolchain/uv-tools/bin/pytest -q .claude/rediacc_hooks/tests/test_wl_reportfold.py` rc=0.
    (ticked) 2026-12-19T11:23:12Z by d778be9d: WR5 landed in 11e6e50033: .claude/hooks/stop/wl_reportfold.py report_item_text folds a report into one item; pytest .claude/rediacc_hooks/tests/test_wl_reportfold.py rc=0 (40 passed)
- [x] WR6 [lead] `/brief` shows a worklist-health fact instead of the raw `--list --open` dump: counts by state, age buckets (under 2 days, 2 to 7, over 7), counts by origin (spawn-track, report fold, hand-added, migrated), the top five themes of the oldest, and every `[?]` and `[>]` in full; `brief.md` and the CLAUDE.md line that calls the listing "~2 KB" say so. Owns: `scripts/dev/brief_facts.py`, `.ci/rediacc_ci/tests/test_dev_brief_facts.py`, `.claude/commands/brief.md`, `CLAUDE.md`. Accept: `PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest -q .ci/rediacc_ci/tests/test_dev_brief_facts.py` rc=0.
    (ticked) 2026-12-19T11:31:18Z by d778be9d: landed b406516b7c (scripts/dev/brief_facts.py worklist_health); pytest .ci/rediacc_ci/tests/test_dev_brief_facts.py rc=0 76 passed
    (corrected 2026-12-19, lead d778be9d) the fact shows every `[?]` row in full and the 10 stalest `[>]` rows (LEASED_SHOWN) with a count of the rest, not every `[>]` row (review finding b406516b.1).
