# Unopenable production config stores: ownership, copies and recovery paths

Read-only review, 2026-12-03T11:23Z. Nothing was written to any database, bucket or config. Every D1 read went through `rediacc_ci.ops.config_security_survey.read_only` (SELECT-only) under `bws_env exec --profile enterprise` (plus `root-login` and `live-console-edge-<r>` for in-process email comparisons; no email, name, token or key was printed). Scripts: `/home/developer/.cache/tmp/vaultdiag2/` (stores.py, probe.py, cmp.py, cmp2.py, cmp3.py, envv.py, label.py, local.py, same.py).

## Confirmed starting condition

- `account-eu`, `account-us`, `account-asia`: `config_key_slots` 0 rows, `config_machine_secrets` 0 rows. Migration `0095_key_slot_methods.sql` applied 2026-11-28 07:19:39 (eu), 07:20:34 (us), 07:21:32 (asia).
- K-M1 and SK-M1 (agent/plans/PLAN-rmcp-policy-record.md:141 and :153) are both open. The migration's own header says "K-M1 re-enrolls them ... before this runs anywhere"; that precondition was not checked by anything before the deploy applied it.
- **Second lock, independent of the slots:** every production entry is envelope v3 (`config_entries.envelope_json.$.envelopeVersion = 3` on all 7 configs). Today's client reads v5 only (`packages/shared/src/config-crypto/constants.ts:48`, `selective.ts:478` "re-enroll the config from a device that holds it"), and the server answers 426 to any reader declaring less than v5 (`private/account/src/routes/configs.ts:230-250`, landed e68fe6f1 2026-11-23). So even with a working slot, no shipped client can open these blobs. Any "keep the data" path needs an old client build from git history, offline.

## Per-store findings

Owner classes: ROOT = the user whose email equals the `ROOT_EMAIL` bws value (role `root`); ORG_A/ORG_B = the `LIVE_CONSOLE_EDGE_<R>_ORG_A/B_EMAIL` bws values; test-like = test-pattern address. Org names were classified in-process and never printed.

### eu c7b1e776 (the operator's own)

| Field | Value |
|---|---|
| Org | 35eb74dc, owner ROOT (user 8e574169, role root), 1 member, 1 team, BUSINESS active |
| Configs | 1 (1880812c), head v384, envelope v3, 77 version rows (307-383), last push 2026-11-16T18:00:45Z |
| Activity | root refresh-token use 2026-12-03T11:01Z; 15 live api tokens, last used 2026-12-03T10:30Z; 3 config tokens live until 2026-12-04T03:22Z (ciphertext only) |
| CEK | gen 2, one completed rotation 2026-09-26 |
| Local copies | `rediacc.json` and `eu-remote.json` cachedVersion 384 = server 384; `eu-edge.json` cv 376. All three carry identical `resources` (sha prefix 74d88598d6: 1 machine, 12 repos, 30 deleted repos, 1 cluster, 1 backup strategy, 1 cloud provider), identical `credentials` and `infra`; encryption mode plaintext |
| Bench copy | `account-bench` holds the same store id: identical `server_secret`, `sdk_master`, org id, created_at, gen 2, no rotation on bench; it has a recovery slot and a passkey slot at gen 2 (2026-11-29) and a live machine secret at gen 2 (2026-11-24T15:21). `eu-bench.json` synced from it today (cachedAt 2026-12-03T10:36Z). Bench has diverged since (head v1246, envelope v5) |
| Legacy copy | `edge-account-db-eu` (retired 2026-11-08, never migrated past 0074) still holds a gen-2 password slot for this store, same `server_secret` |

Recommendation: **reset and re-seed from the local copy** (`rediacc.json`, which equals v384). The 77 retained versions are v3 and unreadable by today's client anyway, so the reset loses only history. Alternative if history or the store id must be kept: copy the bench gen-2 recovery slot row into production with its user id remapped to 8e574169 (the wrapping key is derive(slotSecret, server_secret), and server_secret is byte-equal), unlock with the bench recovery code, then push the local config as v5. This is a production D1 write and still leaves the v3 history unreadable; it is not proven by a decryption (D1 holds no blob content to compare, `config_versions.envelope_json` is NULL on both sides).

### eu 84422891 (T11 smoke test org)

| Field | Value |
|---|---|
| Org | 86e61e8e, test-pattern name, owner test-like (role customer), 1 member, COMMUNITY inactive |
| Configs | 1 (12f2cd24), head v2, envelope v3, last push 2026-10-23T18:23Z |
| Activity | no refresh-token use; 2 api tokens last used 2026-10-23; no config tokens |
| Local copies | `t11-smoke.json`, `t11-smoke-b.json`: cachedVersion 2 = server 2; resources empty (0 machines, 0 repos) |
| Other copies | bench holds the store (same server_secret) with 0 slots and only v1; not in edge-account-db-eu |

Recommendation: **reset empty** (or delete the test org). Nothing of value exists in any copy.

### us 37ad86dd, us 00abae26, asia 52ebf05b, asia 3d3bc8ca (live-console org A and B per region)

| Store | Owner | Config | Head | Created |
|---|---|---|---|---|
| us 37ad86dd | ORG_A (edge-us) | 33cdadfe | v1, envelope v3 | 2026-10-28T04:35Z |
| us 00abae26 | ORG_B (edge-us) | 49da0ceb | v1, envelope v3 | 2026-10-28T04:35Z |
| asia 52ebf05b | ORG_A (edge-asia) | 9886617d | v1, envelope v3 | 2026-10-28T04:36Z |
| asia 3d3bc8ca | ORG_B (edge-asia) | 79ea5712 | v1, envelope v3 | 2026-10-28T04:36Z |

Common: owner role customer on a rediacc-domain address, 1 member, 1 team, PROFESSIONAL inactive, TOTP on, no refresh-token use in the new database, no api or config tokens, no version rows beyond the head, never pushed after creation. Provisioned by direct D1 writes for the 27-90/27-91 live console probes (PLAN-org-executor-connect-timeout-relocate). The one config holds the hostinger probe key, which lives in bws as `LIVE_CONSOLE_PROBE_SSH_KEY`. No local copy. `edge-account-db-us/asia` still hold one password slot each with the same server_secret, but no master password is recorded in bws, and the `LIVE_CONSOLE_EDGE_<R>_RECOVERY_CODE` secrets open nothing: no recovery slot exists for these stores in either database.

Recommendation: **reset and re-seed from bws** (re-provision the probe config from `LIVE_CONSOLE_PROBE_SSH_KEY`) if the live console probes are still wanted on edge; otherwise reset empty.

### us 20e28b5a (live-console org C)

Owner neither ORG_A nor ORG_B (rediacc-domain, role customer), the "org C provisioned fresh for the check" of 2026-10-28T06:24Z. 1 config (a9320ebb) v1, envelope v3, no activity since creation, PROFESSIONAL inactive, no local copy, legacy password slot in edge-account-db-us.

Recommendation: **reset empty** (one-off diagnostic org; nothing references it in bws).

### us 9430e860 and asia 78dc7483 (the operator's own, empty)

Org 35eb74dc (the same org id in every region), owner ROOT, 1 member, BUSINESS active, store created 2026-11-19, **0 configs**, 0 versions, no tokens. Not present in edge-account-db-*. Nothing is encrypted under the lost CEK.

Recommendation: **reset empty**, then enroll with a passkey and a saved kit when the operator first uses the region.

## Recovery paths other than reset

1. **D1 Time Travel.** Cloudflare docs (developers.cloudflare.com/d1/reference/time-travel, dateModified 2026-11-20): restore reaches any minute within the last 7 days on Workers Free or 30 days on Workers Paid; a restore is destructive and overwrites the database in place; Time Travel cannot yet clone or fork a database into a new copy. So a restore of only `config_key_slots` is not possible: it would roll each regional database back past 2026-11-28 07:19Z and discard every later write (sign-ins, tokens, events, billing). The window to 2026-11-28T07:19Z closes about 2026-12-28T07:19Z on Paid. Not recommended.
2. **The deleted password slots.** The same rows still exist, unrestored, in `edge-account-db-eu/us/asia` for 6 of the 9 stores (all but 84422891, 9430e860, 78dc7483), with byte-equal `server_secret`. Today's code cannot use them: the password method is gone from the slot enum, the DTOs, `PUT /slots/password`, `POST /configs/password-enroll` and the CLI (plan K2, K4, K5). They are usable only offline, with an old client build, and only with the master password: the operator's for c7b1e776 (unknown here), and none recorded for the test orgs.
3. **Bench clone (c7b1e776 only).** Described above: the only path that yields this CEK with credentials that exist today (bench recovery code `BENCH_STORE_RECOVERY_CODE_EU` and the bench machine secret).
4. **Live config tokens.** Three for c7b1e776 until 2026-12-04T03:22Z; they reach ciphertext only and never the CEK (`config.service.ts` refreshDeviceToken comment), so they recover nothing.

## Bench and edge

- Bench: `account-bench` (eu, 0095 applied 2026-11-24 00:07), `account-bench-us` and `account-bench-asia` (0095 applied 2026-11-24 14:30/14:32) are healthy: 7, 11 and 9 passkey/recovery slots, 2/1/1 machine secrets, every store holds at least one slot except bench 84422891 (0 slots, the same test-org clone).
- Edge: the production databases ARE the edge databases (`regions.json` d1.name `account-eu/us/asia`, created 2026-11-08). The retired `edge-account-db-*` databases stopped at migration 0074 and still hold only password slots.
- Enterprise company databases (`account-acme`, `account-proof-*`) were not surveyed.

## Side findings

- The `live-console-edge-eu/us/asia` bws profiles still bind `LIVE_CONSOLE_D1_DATABASE` to a retired `edge-account-db-*` database, and their description claims recovery slots that do not exist in any database: the edge live console probes cannot be working as described.
- `account-eu` logged 2,887 `config.auth.ip_mismatch` events since 2026-11-25 (peak 1,048 on 2026-11-27, 7 on 2026-12-03) with no user id: a client is repeatedly using an IP-bound config token from another address.
- Migration 0095 carried a precondition ("K-M1 re-enrolls them before this runs anywhere") that no gate checked before deploy applied it to production.

## Facts the operator must decide

1. c7b1e776: reset and re-seed from the local `rediacc.json` (equal to v384, loses only the unreadable v3 history), or a reverse copy of the bench recovery slot into production (keeps store id and history, needs a production D1 write and an old client to read history)?
2. Is the 30-day Time Travel window to be kept open as an option at all (it closes about 2026-12-28), given that a restore rewinds the whole regional database?
3. Live-console orgs A/B (us, asia) and org C (us): re-seed the probe config from bws, reset empty, or delete the test orgs entirely?
4. 84422891 (T11 smoke): reset empty or delete the org?
5. 9430e860 and 78dc7483: reset empty now, or leave until first use?
6. SK-M1 and K-M1: close them as superseded by the reset (no store holds a readable v3 envelope to re-encrypt), with this file as evidence?
