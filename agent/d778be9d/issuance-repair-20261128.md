# Issuance override repair, 2026-11-28

Operator ruling ASKED:2026-11-28T18:14Z: fix now, with direct D1 record edits allowed. Script private/account/scripts/repair-issuance-overrides.ts (account 509886f3). Bench applied first (bench-eu 38, bench-us 13, bench-asia 6 cleared; a rerun clears 0).

| Region | D1 | Bookmark before the write (restore target) | Cleared | Kept overrides |
|---|---|---|---|---|
| eu | account-eu | `00000c4d-00000018-00005131-a0ab489e29a56b6a32c2543f889027f7` | 9 | 4 |
| us | account-us | `000002ef-00000000-00005131-520d1a1ce5ed0feb4245b75e512afa9f` | 7 | 0 |
| asia | account-asia | `000002fe-00000000-00005131-836b521c2e413f8b1a09b88a5660858a` | 4 | 1 |

Restore a region: `npx wrangler d1 time-travel restore account-<region> --bookmark=<bookmark>` (operator-run; it rewinds every write after the bookmark).

## Community overrides cleared (ruling ASKED:2026-11-28T21:00Z)

The 4 Community rows the repair kept (old copies from an earlier plan) were set to NULL with a compare-and-swap on id, plan and value; the Enterprise 100000 stays.

| Region | Bookmark before | Rows changed |
|---|---|---|
| eu | `00000c55-00000000-00005131-322cf31ac6b78690ff6a847ae649386c` | 3 |
| asia | `00000306-00000000-00005131-e327562d77d47312880844a561abc656` | 1 |

## ops-health Worker deploy (2026-11-28 ~21:35Z)

`deploy_ops_health --targets-ref ops@hostinger --config eu-bench --targets-path ops-targets.json --write` (dry run first, one change: code). Version before `a7c92ac1-3785-438e-ad90-7f5ca06ab6b7`, after `182f8c97-4f5f-4959-be9d-9fb0cbb5e988`. Rollback (operator-run, from workers/ops-health): `npx wrangler rollback a7c92ac1-3785-438e-ad90-7f5ca06ab6b7`. Bench companies do not report a heartbeat by design and production has 0 companies, so no company Worker was redeployed.
