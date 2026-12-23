# Live runs: the runner brief, the evidence and the ticks

This page is the one home of the rules for a live run: a plan step proved by a command on a real target. The limits per target are not here. They are the `access` and `protected` entries under `tiers.live` of `.ci/config/proof-tiers.json`, printed by `python3 scripts/dev/drill_facts.py --me <me>`, and no brief and no note adds one.

## Who runs what

- **The proof cycle comes first.** `./run.sh worktree proof cycle --me <me> --targets <list>` runs every step with an `Accept: live-proof` line from the proof tree, one frozen snapshot, beside the landings. It prints the ready tick lines and commits nothing.
- **A runner agent** takes what the cycle cannot reach: the hand-run checks of every target, and production.
- **One machine, one runner.** No lock enforces it, so each brief names the machines the runner owns. A machine found busy with another run is waited for, never shared.
- **A step that needs another target's machine** is reported `not-run` with the unblocker `target:<name>`, never `blocked`, and goes to that target's runner in the same round.
- **A running land holds no target**, since the snapshot is frozen. The one valid hold is per step: its code is in an unlanded lease, which the hold names. A whole target is held only when every startable step of it is held that way.
- **A snapshot goes stale** only when more than `proof_tree.max_behind` commits that touch a proof surface have landed since (`./run.sh worktree proof status` prints the count). `./run.sh worktree proof` then moves it to the tip and the cycle runs again.
- **A VM receipt covers one tree.** The `vm:check` evidence of the development branch does not cover the push of the landing PR, which records its own in the landing tree.
- **What builds on this machine waits its turn.** `vm:check`, an end-to-end suite and `release:local` run one at a time and never beside a full check run. The remote targets do not wait. In a VM list the checks on machines that are already up come first, and the steps that need a VERIFIED `vm:check` receipt come after it.
- **Agent types**: `account-dev` for bench, `ops-vms` for the VM fleet (`e2e-local` for a list of suites), `general-purpose` for hostinger and production, each on `sonnet`.

## The brief

A brief stands alone, and carries the target's row of the Limits table word for word.

```
Plan: none -- live runner <target>
Owns: none -- live runner <target>: edits no tracked file

PR-TASK <epic id>, repo <main checkout>, proof tree <path>, branch <branch>, lead session <me>.
Any command that builds, deploys or tests the code of the tree runs in the proof tree.
Target: <name>. Machines owned: <names>. Limits: <the target's row of the Limits table>.
Production only: the ASKED line that covers each step that changes something.
Read docs/agent-reference/live-runs.md first.

Steps, in this order (shared setup first, reads before changes, destructive last):
  1. <PLAN-file>.md#<sig8> <label>: <command>

Evidence file: /tmp/writers-now/<branch>-<stamp>-evidence-<target>.md
```

## The commands per target

The cycle is the route for every step it reaches. These serve the steps it cannot:

| For | Command |
|---|---|
| bench deploy | `PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench --region <eu\|us\|asia>` |
| enterprise proofs on bench | `./run.sh enterprise proof <name> --bench`, with `ENTERPRISE_PROOF_BWS_PROJECT` set to the id of the admin bws project |
| `vm:check` | `npm run vm:check -- --commit <sha> --changed` |
| drills | `PYTHONPATH=.ci python3 -m rediacc_ci.drills.<name>` |
| end-to-end suites on the VMs | `rediacc_ci.env.create_e2e_env`, then `rediacc_ci.testrun.e2e` (the `e2e-local` agent holds the recipe) |
| edge | `npm run release:local -- --channel edge [--workers-only --regions <list>]`, production runner only |

## What a runner does

1. Before a step: `worklist.py --plan-investigate <me> <plan> <sig> <absent|partial> commit:<landed sha> fileline:<path>:<n> -- <what the run will prove> --write`.
2. The command runs as the step states it, as its own background call read to completion, with no polling loop. Its output and exit code go to a log.
3. The step is read clause by clause before it is called done. A proof that covers one target only says so.
4. A failed run is not retried blind. The runner records it and goes on; only a step whose own `Depends on:` names the failed one waits.
5. `repo list` and `backup usage` are compared before and after each step that changes something on hostinger or production.
6. One `TICK` line per step goes to the evidence file.
7. A step that is not finished also gets one note.

A runner never ticks, never runs `git add` or `git commit`, never edits a tracked file and never touches a machine outside its brief. The ledger rows its verbs write stay uncommitted for the lead.

The `TICK` line:

```
TICK <PLAN-file>.md#<sig8> <done|partial|blocked|untouched> commits=- landed=<sha|-> owed=<...|->
  close: worklist.py --plan-tick <me> <plan> <sig> '<live-proof line, or command rc=0 log=<path>>' --write
```

The note:

```
worklist.py --box-note <me> <plan> <sig> <partial|blocked|not-run|failed|done-pending-tick>
  --reason '<one line>' --unblocker <target:<name>|lease:<id>|item:<id>|box:<PLAN-x.md>#<sig8>|push|operator|time:<ISO8601Z>>
  --next '<the next step>' --evidence '<log path, or command rc=<n>>' [--retry-after <ISO8601Z>]
```

An unblocker is something a reader can check. A sentence is none: it holds nothing, and nobody looks at it again. An evidence file written without notes is turned into them by `worklist.py --box-note-import <me> <file>`.

The report is the `TICK` lines, the path of the evidence file, and each step not run with its reason.

## Evidence

- The log exists, and shows the command and its exit code. A summary is no evidence.
- The code under test is on the branch tip: `git merge-base --is-ancestor <sha> HEAD`.
- A step with an `Accept: live-proof` line is recorded with `worklist.py --live-proof <me> <plan> <sig> --write`, without `--tick`. Only a VERIFIED run writes a row, and the full log is `.ci/cache/live-proof/<id>.log`.
- A production step that changes something records the rollback version and each D1 bookmark before it starts.

## Ticks

- **Only the lead ticks, one call at a time.** `--plan-tick` rewrites the plan, `.ci/config/plan-boxes.json` and `agent/INDEX.md` whole and takes no lock. The ledger verbs take one, so runners may write at once.
- **Before a tick the lead checks** the log, the accept text clause by clause, the commit on the tip, and that every step it depends on is done. A step whose tick would need `DEPS-WAIVED` is not run.
- **The ticks are one commit, right before the gate run.** A tick touches plan files, so ticks committed one by one void the `ci:quick` receipt each time. The commit names only the paths this session wrote: `agent/plans/`, `.ci/config/plan-boxes.json`, `agent/INDEX.md` and the `live-proof`, `plan-investigation` and `plan-box-progress` ledgers.
- **A runner still at work** at that point keeps its rows uncommitted, and they ride the next batch.
- **A runner is resumed, not replaced.** While its list has startable steps the lead continues it with `SendMessage`, and its item holds a lease on the real agent id.
