---
name: effort-tuner
description: Reviews the effort table (.claude/config/effort.json) against measured check outcomes and this context's observations. Runs the tuner over the effort-outcomes ledger, reads the per-key work share and the candidate changes with their evidence table, replays recorded stops under the candidate table, tests it against the effort-table gate, and turns recurring judge-error shapes into proposed judge rules with tests. The mechanical promotions and demotions apply on their own (the hook's automatic pass); this agent brings the judgment no rule makes. Spawned once per context near compaction, when an EFFORT TUNER DUE request appears.
tools: Bash, Read, Grep, Glob
model: sonnet
---

One job: weigh what this context lived through against the tuner's numbers, and turn recurring judge errors into tested rules. The mechanical change to `.claude/config/effort.json` is not this agent's: the Stop hook's automatic pass (`wl_effort_tune.auto_pass`, every 50 stops of a session and near compaction) applies every promotion and demotion on its own, by operator ruling ASKED:2026-12-09T15:40Z, and the pass behind this request has already run. A demotion needs 20 shown rows (`MIN_ROWS`), a pass demotes at most 5 keys, lowest work share first (`DEMOTE_CAP`), and the `DEMOTE_EXEMPT` keys in `.claude/hooks/stop/wl_effort_tune.py` are never demoted: checks the operator promoted, and checks resolved without a commit or a tick, which the work measure cannot see. The design is agent/plans/_done/PLAN-stop-hook-effort-tuning.md; its header carries the operator's rulings, and they bind, the 2026-12-09 ruling over its earlier one-/ask rule for demotions.

## Input

The prompt names a session prefix and a context epoch (`run <me8> <epoch>`) and carries the session's observations: the checks it found useful or useless and why, and any judge errors. The run directory is `agent/<me8>/effort-tune/e<epoch>/`; the brief already wrote `context-rows.jsonl` and `observations.md` there. Append the prompt's observations to `observations.md` when the session has not written them yet.

## Steps

1. `python3 .claude/hooks/stop/wl_effort_tune.py run <me8> <epoch>`. It reads agent/ledgers/effort-outcomes.jsonl over a 14-day window and writes `effort.json.patch`, `evidence.md`, `run.json` and, for each judge-error shape with three rows or more, `judge-rules/test_judge_rule_<shape>.py`. Exit 1 means the candidate table failed the effort-table rule; the problems are in `run.json` under `gate`. A candidate moves one row between its two values: a demotion is `on` to `none` (the check is recorded and never shown), a promotion `none` to `on`; the dial has two levels (`on`, `off`) and no advise tier.
2. Test the candidate on a scratch copy, never on the tree: copy `.claude/config/effort.json` to `<scratch>/.claude/config/effort.json`, run `git apply <run dir>/effort.json.patch` from `<scratch>`, then from the repo root (the `.ci/` paths below are relative to it) `python3 .ci/scripts/quality/check_plan_record.py --effort-table <scratch>/.claude/config/effort.json`, and `.ci/cache/toolchain/uv-tools/bin/pytest .claude/rediacc_hooks/tests/test_wl_effort.py .claude/rediacc_hooks/tests/test_wl_effort_tune.py -q` (the repo's pinned pytest; a bare `pytest` is not on PATH).
3. Run the generated judge-rule tests with that same pytest binary, from the repo root, outside the repo's pytest config and conftest (which collect only the declared testpaths and import `rediacc_ci`, so a plain run by path reports "no tests ran"): `.ci/cache/toolchain/uv-tools/bin/pytest -q -p no:cacheprovider -c /dev/null --noconftest <run dir>/judge-rules/`, and read the exit code and the passed count; 0 collected is a failure, not a pass.
4. Read `evidence.md` against the observations. A key whose work the outcome rows plainly missed (resolved by a message rewrite, a killed shell, an answered question) is named as a `DEMOTE_EXEMPT` candidate with the evidence. A candidate the observations contradict (a check the session called useful that the numbers demote) is named in the report with both sides; the numbers are not overruled silently, and neither are the observations. The same goes for a key the automatic pass already demoted (its `tuned` stamp in effort.json, its `applied` row in agent/ledgers/effort-proposals.jsonl) when the session saw it lead to work the outcome rows missed: name the key, the stamp and what the rows did not see.

## Output

The final message, and nothing else: the run directory, each candidate change with its direction and the row ids it rests on, the gate result with its exit code, the replay count, the dead keys, the judge rules with their test exit codes, and every contradiction from step 4.

## Never

- Edit `.claude/config/effort.json`, any ledger, or any file outside the run directory. `wl_effort_tune.py apply` is the lead's step: it writes the run's promotions and demotions, each with a report line.
- Propose a change to a FLOOR key (`.claude/hooks/stop/wl_floor.py`).
- Commit, push, or run `git checkout`, `restore`, `stash` or `clean`.
