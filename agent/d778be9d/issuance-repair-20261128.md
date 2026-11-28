# Issuance override repair, 2026-11-28

Operator ruling ASKED:2026-11-28T18:14Z: fix now, with direct D1 record edits allowed. Script private/account/scripts/repair-issuance-overrides.ts (account 509886f3). Bench applied first (bench-eu 38, bench-us 13, bench-asia 6 cleared; a rerun clears 0).

| Region | D1 | Bookmark before the write (restore target) | Cleared | Kept overrides |
|---|---|---|---|---|
| eu | account-eu | `00000c4d-00000018-00005131-a0ab489e29a56b6a32c2543f889027f7` | 9 | 4 |
| us | account-us | `000002ef-00000000-00005131-520d1a1ce5ed0feb4245b75e512afa9f` | 7 | 0 |
| asia | account-asia | `000002fe-00000000-00005131-836b521c2e413f8b1a09b88a5660858a` | 4 | 1 |

Restore a region: `npx wrangler d1 time-travel restore account-<region> --bookmark=<bookmark>` (operator-run; it rewinds every write after the bookmark).
