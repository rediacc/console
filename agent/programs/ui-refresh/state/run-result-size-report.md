# Run result store size report (RS2)

Measured by `private/account/tests/integration/console-runs-row-budget.test.ts` (SQLite `length` of every `console_runs` column of a maximal row, every column filled to its bound, 64 full steps, a 1 KiB sealed argument object) and by the bound `RUN_RESULT_MAX_SEALED_CHARS` in `packages/shared/src/config-crypto/run-result.ts`.

## D1 bytes per run

| | Maximal row | What the row holds for output |
|---|---|---|
| Before (migration 0216 absent) | 33,923 bytes (computed: the measured 21,784 after, minus the 149-byte pointer, plus the 12,288-character sealed tail) | the sealed tail, up to 12,288 characters |
| After | 21,784 bytes (measured by the row-budget test) | a pointer: `result_key` (142 bytes at the widest ids), `result_bytes` (6), `result_partial` (1) |

A typical run with no steps and no arguments drops from the tail's size to the pointer's: the tail column is gone, so D1 keeps only small fixed-size fields per run. The row stays under the 36 KiB ceiling `docs/d1-scaling-review.md` states.

## R2 bytes per run at the cap

One object per run, stored as the sealed base64 text: at the caps (256 KiB result, 8 KiB tail, 71-byte header, 28-byte seal overhead) the plaintext is 270,407 bytes and the sealed object 360,580 bytes (about 352 KiB). The per-org budget (`MAX_RESULT_BYTES_PER_ORG`, 64 MiB) therefore holds about 186 runs at the cap; a typical run (a few KiB of result, a short tail) holds thousands. A replaced upload deletes its earlier object after the row moves, so one run never holds two.

## Risks recorded

- Runs recorded before the migration lose their tail (clean break).
- An upload past the budget is a 409 `RUN_RESULT_ORG_FULL` that stores nothing; the run still ends with its pointer empty.
