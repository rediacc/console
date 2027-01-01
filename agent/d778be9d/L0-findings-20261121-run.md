# L0 `c71522b8` (PLAN-ciquick-cpu.md:147): the 2026-11-21 landing ci:quick

## The run, identified

- **Run id:** `20261121-035657-1272399`, landing tree `/home/developer/console-landing`, branch 1104-1, head b32c1f544 (STATE text in the lead transcript, 2026-11-21T04:02:19Z). Started 03:56:58Z, ended 04:31:58Z, kept clone `~/.cache/rediacc/ci-quick-clones/console-landing-47d8bda5`.
  - Source: `/home/developer/console-landing/.ci/cache/ci-quick-events/20261121-035657-1272399.jsonl` line 1 (`"at":"2026-11-21T03:56:58.044Z"`, `"gates":373`, `"sched":"cores"`).
  - Lead launch: transcript `d778be9d-...jsonl`, tool_use `toolu_012rjTc5ukGskU2hKRDMDUum` at 03:56:31Z. The command was `npm run ci:quick > /tmp/m/ciquick-landing-$H.log`, run as background task bjzgqfycx.
- **Summary line** (bjzgqfycx output, read 04:34:08Z): `ci:quick: carried 0, ran 373, wall 2124 s (setup 6 s), exit 1` and `RED: check:deps, check:types:incremental, check:ci-account-server, check:ci-ops-health, build:www, check:ci-lane-budget`.
- **The three timeouts,** from the events file lines 4, 7 and 9:
  - `check:deps TIMED OUT after 300.6s (limit 300s)` at t=311 s, in preflight.
  - `build:www TIMED OUT after 300.8s (limit 300s)` at t=882 s.
  - `check:ci-account-server`: wall 1314.6 s, which the log shows as `TIMED OUT at its 1314.4s limit, process group killed`. Its first_error is a `StripeConnectionError`.
- **Not load:** check:types:incremental failed on `packages/www/tsconfig.json` with TS2339 (`ImportMeta.env`), from a missing `.astro` env typing in the clone. The lead checked this at 04:34:25Z.
- **The same tree was then re-run green.** Run `20261121-043456-2244631` (04:34:56Z, 55 gates) passed all three timed-out gates on the same tree. Its receipt is `/home/developer/console-landing/.ci/cache/receipts/dddab748495c837bc62bf7623265796727f80b47.json` (finishedAt 05:00:38Z, `carriedFrom: null`, verdict ok):
  - check:deps took 240.7 s against a 300 s limit.
  - build:www took 241.9 s against a 300 s limit.
  - check:ci-account-server took 1240.1 s against a 1314 s limit.

  So the reds were contention, not code. Even the green rerun used 80-94% of each limit: these three gates sit close to their timeouts under normal load too.
- **Load figures and where they come from:**
  - The lead read `/proc/loadavg` at 04:34:26Z, 2.5 min after the run ended (tool_use `toolu_01F9Tb19wLCBjfypenExrQB1`): `1.78 8.31 22.38`. The 15-minute value of 22.38 is the plan's "load about 22".
  - The plan's "load peaked at 39" is a **different moment.** Agent a49fbe999e1bbdc7e read `39.03 33.58 21.45` at 11:48:03Z. That was during landing run `20261121-114119-805511`, which had no timeout. The plan context at PLAN-ciquick-cpu.md:145 runs the two together, and should be corrected when L0 is ticked.

## Q1: did the core lease degrade? Unproven either way. The direct evidence is gone.

- **Where the lease state would have been printed:**
  - The header prints `ci-runner: core lease: ...` to stdout only (scripts/ci-runner/run.ts:6654).
  - The possible values are written at scripts/ci-runner/lease-client.ts:196 (inherited), :203, :224 and :235 (`core lease: NONE ...`) and :253 (`machine-wide broker, N of M token(s) free at start, K run(s) registered`).
  - A mid-run degradation prints `ci-runner: WARNING: the core lease failed mid-run (...)` (lease-client.ts:248).
- **What is lost:**
  - That stdout went to `/tmp/m/ciquick-landing-b32c1f544.log` and the bjzgqfycx task output. Both are gone (`ls /tmp/m/ciquick-landing-*` reports no such file, and so does `tasks/bjzgqfycx.output`).
  - The lead's 04:34:15Z grep of that log looked only at FAIL blocks, never at the header, so no transcript quotes it. Searching every 2026-11-21 transcript row for `core lease:` finds only the 14:14:12Z run (`24 of 24 token(s) free at start, 1 run(s) registered`), which is a later run.
- **There is no broker log.** `.ci/rediacc_ci/core_lease.py` writes no log file, only live run registrations and per-token `<i>.json`/`<i>.lock` sidecars under `/run/user/1000/rediacc-cores/`. These describe current state, not history. "The broker log" named in the box does not exist as an artifact.
- **The receipt is gone too.** It was keyed by tree, and the green rerun on the same tree overwrote it (dddab748, gatesMeasured 55). Its `utilisation.queueDelays` would have shown `blockedBy: lease`. A degraded lease returns `UNBOUNDED` (lease-client.ts:259-260) and never blocks.
- **Indirect evidence: the lease was alive on every surviving run that day.**
  - The rerun receipt dddab748 has `heldBack.lease: 3` and `check:ci-account-server` queued 283,627 ms `blockedBy: lease`.
  - The landing receipts c25818f4 (11:23Z, `heldBack.lease: 31`), cad9a621 (12:02Z, `lease: 9`) and f11b5c9d (08:20Z, `lease: 8`) show the same.
  - Runs 34 minutes before and after the timeout run had a working broker, but that does not prove this run had one.
- **No second ci:quick competed for tokens.** The development tree's ci:quick (launched at 03:17Z, log `ciquick-c45d6ebf5.log`) had finished before 03:51Z: the lead read its FAIL lines at 03:51:26Z. No other ci:quick or vm:check was launched between 03:56 and 04:32Z by the lead, its sub-agents, or peer session 98cec5a6 (whose only tool calls then were SendMessage and WebFetch).

## Q2: processes outside the lease. Present and named. Their share can only be estimated.

Live in 03:56:58-04:31:58Z, from the lead's Agent spawns and the sub-agent transcripts under `d778be9d-.../subagents/`:

| Class | Who | Leased? |
|---|---|---|
| Lease writers started in the run's first 30 s | a2ae4b1869d8f09e7 (RB3, gate-author, opus; 03:57-04:30), a2197ecd4f44772c8 (R1, opus; 03:57-04:23), adc0de51034a83247 (review verbs, opus; 03:58-04:29), ac150e184c13670d9 (renet i18n, sonnet; 03:58-04:08) | Only their pytest calls, through the wrapper `.ci/cache/toolchain/uv-tools/bin/pytest`, which leases (core_lease `pytest` verb; .ci/bootstrap.sh:66, :163) |
| Writer commands that bypass the lease | `go build ./... && go test ./pkg/i18n/... ./cmd/renet/...` (ac150e18, 04:04); `npx tsx scripts/ci-runner/run.ts --selftest` twice (a2197ecd, 04:01 and 04:05); `npm run -s check:ci-guard-mutations` (a2ae4b18, 04:24; it spawns one guard run per mutant); `npx tsc -p scripts`, biome, and `pins.ts --selftest` x5 (a3ad8d7105479c0fb, 04:07-04:20); adc0de51 tried `../.venv/bin/python -m pytest` once (04:06), which bypasses the wrapper | No |
| The lead's own commands | renet `go build ./... && go test` after a cherry-pick (04:09), hook pytest (04:29), cherry-picks | Only pytest is leased |
| Claude Code processes and hook dispatch | 1 lead + 4-6 sub-agents, each tool call running the guard chain. The chain was starved: `HOOK MEMBER TIMED OUT after 60s ... --chain pre-agent` at 03:58:25Z, during the 4-writer spawn | No |
| Gate process trees above their grant | Not provable for this run (no receipt). Gates are counted in `gatesCpuS`, so they are not "outside" the lease in the receipt's accounting | Lease grants cores, not CPU time |

**Share of load: not measurable for this run.**
- Nothing sampled processes (no ps or top record).
- The run's own `utilisation` block (machine-wide `busyCoreS` against `gatesCpuS`, scripts/ci-runner/report.ts:186-214) was overwritten with the receipt.
- The nearest proxies are same-day landing receipts, computed as non-gate busy core-s over machine busy core-s:

| Receipt | Finished | Non-gate core-s | Share of machine busy | Notes |
|---|---|---|---|---|
| dddab748 (the rerun) | 05:00Z | 28,019 - 20,747 = 7,272 | 26% | writers a2ae4b18 and adc0de51 ended at 04:29-04:30, R2 opus writer started 04:28 |
| c25818f4 | 11:23Z | 23,079 - 17,144 = 5,935 | 26% | |
| f11b5c9d | 08:20Z | 24,971 - 20,693 = 4,278 | 17% | |
| cad9a621 | 12:02Z | 20,257 - 16,679 = 3,578 | 18% | |

These suggest that about a sixth to a quarter of machine CPU during a landing ci:quick came from outside the run's gates. The timeout run had 4-6 writers live, the most of any run in this table, so its share was plausibly at the high end or above. That is an inference, not a measurement.

## Can the box be ticked?

**Partly.** Two of the Accept's three clauses can be met. The third cannot be met as written.
1. **Names the run:** met, with the pointers above.
2. **Quotes the header or broker line, or its absence:** only as "evidence gone". No header survives. Tick text could say: "header line unrecoverable: the log `/tmp/m/ciquick-landing-b32c1f544.log` was deleted, and the lead's grep at 04:34:15Z read only FAIL blocks. No broker log exists (core_lease.py writes none). Every surviving receipt that day shows `heldBack.lease > 0` (dddab748, f11b5c9d, c25818f4, cad9a621), so the broker worked before and after."
3. **Names the uncounted classes with their share:** the classes are named (table above). The share can only be given from the proxies (17-26% of machine busy outside gates, same-day receipts), not for this run.

**Verdict for the lead:** tick only with an evidence line that states the gap plainly, or an operator correction to the Accept ("share estimated from same-day receipts"). Otherwise the box stays open with nothing left to recover; a re-diagnosis needs a new incident.

**Finding (a defect, separate from this box):** the lease state of a ci:quick run is never persisted.
- It goes only to stdout (run.ts:6654). The `run-start` event, the receipt and the ledgers all omit it, and per-tree receipt overwrites remove the `utilisation` evidence of a red run once the same tree is re-run.
- The smallest fix is to add `lease: {kind, note, total}` to the `run-start` event and to the receipt, and to append a `lease-degraded` event at lease-client.ts:248.
- Without that, a future L0-style diagnosis hits the same wall.
