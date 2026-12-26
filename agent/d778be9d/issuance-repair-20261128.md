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

## Signed blob regeneration (2026-11-29)

Ruling ASKED:2026-11-29T04:00Z (worklist #8ad00bb2). Candidates: rows whose override is NULL and whose `signed_blobs` payload `maxRepoLicenseIssuancesPerMonth` differs from `resolveEffectiveLimits` at the account HEAD gitlink (read-only D1 query through the config-blob-migration profile).

| Env | Candidates | Writes | Mismatches after |
|---|---|---|---|
| bench-eu | 5 (PROFESSIONAL, inactive, 5 licences; blob 2000, source rules 10000) | 5 x 200 | 5 |
| bench-us | 0 | 0 | 0 |
| bench-asia | 0 | 0 | 0 |
| eu | 0 | 0 | 0 |
| us | 0 | 0 | 0 |
| asia | 0 | 0 | 0 |

(corrected 2026-11-29) 'Mismatches after' is counted against `resolveEffectiveLimits` at the account HEAD gitlink, which the deployed Workers predate; the 5 bench-eu blobs match the deployed rules (2000) and are the 5 mismatches against the undeployed ones, so the count stays 5 until the bench account deploy and a second re-sign.

No production write, so no Time Travel bookmark was taken. `PUT /admin/subscriptions/:id {"maxRepoLicenseIssuancesPerMonth": null}` answered 400 Validation error on bench-eu: the deployed Worker predates account 5541323b, which made that field nullable (nothing was written). The bench-eu re-sign used `PUT {"maxActivations": <current value>}` (5 -> 5, plan unchanged, override absent), which sets licenseVisibleChanged in the deployed code. Each blob moved from sequence 1 to 2 and still carries 2000, because the deployed shared package predates ef2354f360, which scales issuance per licence. The five blobs match the deployed rules and differ only from the undeployed ones. Re-signing them is needed again after the bench account deploy that carries ef2354f360 and 5541323b.

Exposure under the deployed (unscaled) rules: rows with a NULL override, a per-licence plan and more than 1 licence now resolve to the plan base until that deploy. eu 2 (BUSINESS active, 20 licences), us 4 (1 BUSINESS active, 40 licences; 3 PROFESSIONAL inactive), asia 2 (PROFESSIONAL inactive), bench-eu 6. None has a signed blob in production; the live issuance cap is the affected value.

Production health after: eu 200, us 200, asia 200.

(corrected 2026-11-29) This health reading follows the signed-blob regeneration, which wrote nothing in production. The commit message of the overrides-restore record (309072d838) cites eu 200, us 200, asia 200 as the result after the overrides restore below; this file holds that one reading and the overrides section records no separate health check, so the reading is not dated to the restore.

## Overrides restored under the deployed resolver (2026-11-29 ~04:20Z)

The deployed account Workers predate ef2354f360 and 5541323b, so an empty override reads as the plan base alone, not base x licences: the 2026-11-28 repair lowered the live limit of the rows below (3 active BUSINESS orgs went from 100000/200000 to 5000). Each row gets base x maxActivations as an explicit override (the value the new code derives), with a compare-and-swap on NULL and the plan. Clear them again after an account deploy that carries both commits.

| Region | Bookmark before | Rows changed |
|---|---|---|
| eu | `00000cb8-00000000-00005132-9129a5f328744fcfc9b6ab8c589cf103` | 2 |
| us | `00000354-00000000-00005132-60452a895f9e4d9a531ba4ae97f18041` | 4 |
| asia | `00000363-00000000-00005132-fd3c1ab22f624e517fa1bbb8721929c4` | 2 |
