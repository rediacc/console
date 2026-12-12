## SESSION d778be9d 2026-12-12T15:32:44Z

Session d778be9d, lead in the main checkout on 1121-1, operator present. Written ~15:30Z 2026-12-12, context near compaction.

## Big pieces
- GPU: pinned Gemma engine running from lease d778be9d-1488 on 127.0.0.1:8080 (stop: cd .claude/worktrees/d778be9d-1488/private/ai-lab && AI_LAB_MODELS=/tmp/ai-lab-engine-models docker compose -f engine/compose.yml down). Main runs: 86/87/88 of 147 passed, 17 verdicts flip at temperature 0 (#ebcf66ce, likely prompt-cache and 2-slot reuse). Held-out run in progress.
- /brief progress bars done (b8a854d634, 789189d4f4, 0608b3bd82: PR slice reads open draft PR #607).
- Land queue is the bottleneck (~90 entries). Queue-promotion fix da0e2b49d7 rides entry 1585 as a repair.

## Delegated
- a129792ae0feb703c: item #5d81c3c9, owns nothing (results under lease 1487 private/ai-lab/results/); accept: summary file .ci/cache/ai-lab/sf8-baseline-*.md with per-group counts and the determinism verdict.

## Next action
1. When entry 1585 lands: promote the tip-red fix entries with `./run.sh worktree land --queue <lease> --me d778be9d --repair all` for leases 1491 (entry 1549), 1306 (1547), 1493 (1551), 1496 (1559), 1500 (1568), 1503 (1571), 1507 (1581).
2. When the held-out run ends: run the 10 flipping scenarios twice with cache_prompt:false (#ebcf66ce); if identical, set --parallel 1 in engine/compose.yml (lease 1488) and redo the baseline.
3. After entries 1547 and 1549 land: rerun the orphan-suite test (#be8ce5aa).
4. After 1561 and 1578 land: tick SU1-SU5; after 1578 tick BB6 (PLAN-box-lease-binding.md#6f895332); after 1584 and 1527, LG10.
5. Mark review findings with landed shas: d647e218.1 (b2828b5db1), d647e218.2 (d6406feb21), 0f4bb0a2.2/.3 (0fdccf4be1), a55a2a9d.1 (2364f8eb).
6. After 1574 lands, gc lease 979; decide lease 1083 (old pins, staged agent/ edits, likely superseded by 1488).

## Owed ticks
- tickable after landing: settings-ui-components SU1-SU5, box-lease-binding BB6, local-load-github-feed LG10, settings-ui-gates SU8b, machine-access-approvals#928bb627 (lease 1414).
- writer-chains-and-floor#7ae9c250 partial: owes a migration-number test and an accept run.
- live-owed boxes listed in the previous STATE section remain (git show 0a059dfaf0:agent/d778be9d/STATE.md).
