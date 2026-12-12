## SESSION d778be9d 2026-12-12T16:21:04Z

## Big pieces
- Land queue drains writer leases. Queue promotion (`--repair <area>|all` on a queued lease) landed (f6c01ec654). Tip reds still set leases aside until the orphan-suite leak fix (entry 1549) and floor-subset fix (entry 1567) land.
- Stop-hook speed-up: done in lease d778be9d-1513, commit a4088187d2, entry 1602. Real stop 303 s -> 65 s (warm 38 s). Cause was one quadratic regex audit (wl_landclaim.audit); threads only for independent gh/git reads (wl_parallel.py, affinity width). Its findings not yet tracked: scheduled-runs read 404s on a registered workflow (pinned test), check:ci-env-registry red with 171 names, `git archive` in a lease wrote an empty tar, next hot spots lease reads and box classification.
- Gemma (GPU): baseline done (main 86/87/88 of 147, held-out 25/40, paraphrase 37/58; .ci/cache/ai-lab/sf8-baseline-20261212T1547Z.md). 17 verdicts flip. Probe agent a45fdabdc50aeb9ed (#ebcf66ce) still running cache_prompt on/off and --parallel 1; result goes to .ci/cache/ai-lab/determinism-probe-*.md. sim/src/baseline-report.ts is missing.
- Live bench/hostinger runs held on the hostinger preflight fix (lease 1432, entry 1594) and transfer drill fix (lease 1433, entry 1597), both repairs.

## Queued re-landings (refreshed onto 2559bf2e51)
1594 lease 1432 (verify it landed 5b955d16b3, then review-mark e876c0ef.1/.2 fixed <landed sha>), 1597 lease 1433, 1596 lease 1395, 1599 lease 1376, 1598 lease 1461, 1600 lease 1414, 1601 lease 1408, 1595 lease 1464, 1602 lease 1513.

## Owed ticks
- `worklist.py --box-audit d778be9d` lists 45 owed boxes; most are live-owed and wait on the bench/hostinger runners; run each printed `--box-judge ... --write`.
- After landing: SU1-SU5, BB6 (PLAN-box-lease-binding.md#6f895332), LG10, SU8b, machine-access-approvals#928bb627.
- Review marks: d647e218.1->b2828b5db1, d647e218.2->d6406feb21, 0f4bb0a2.2/.3->0fdccf4be1, a55a2a9d.1->2364f8eb.

## Next action
1. Track the speed-up writer's four findings with `worklist.py --add`.
2. When 1594/1597 land: start bench and hostinger runners via a proof cycle from the proof tree.
3. Read the determinism probe when it reports; if confirmed, record the engine setting on #ebcf66ce and redo the baseline.
4. #2d068e8c (refused refresh exits 0): staff a lease writer.
5. Run the box-audit judges.
