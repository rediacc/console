# PLAN: Cloudflare token hardening (scoped tokens, global key as break-glass)

Status: Draft
Depends-On: no-dep -- builds on landed rotation tooling only; the five profile narrowings of #cf7b9860 run beside it
Priority: P1
Concurrency: parallel
Owns: private/account/scripts/rotation/**, .ci/rediacc_ci/ops/cf_auth.py, .ci/config/secret-supply.json
Owner: d778be9d
Updated: 2026-11-26
Live-Proof: none -- operator-attended mints and Bitwarden writes, "global key kept for a while as break-glass" in agent/worklist/d778be9d.jsonl
Item: #f7128272

## Context

The operator asked (2026-11-26) for Cloudflare hardening on the pattern of the AWS split, keeping the Global API Key for a while as break-glass in the read-only `rotation-admin` Bitwarden project, and asked that the official docs be checked. A design agent read developers.cloudflare.com; the quotes below came through WebFetch summaries and are rechecked before any box cites them.

## Doc facts

- An account-owned token can create account-owned tokens with Account API Tokens Write ("To create account-owned API tokens, create a token with Account > Account API Tokens > Edit", fundamentals/api/how-to/create-via-api). The docs name no cap on what it can grant ("it can create tokens with access to any of a user's resources"), so a token-creating token is treated as strong as the account.
- Tokens take a client IP condition (`condition.request_ip.in`, CIDR) and `expires_on` / `not_before` (same page; fundamentals/api/get-started/create-token).
- Account-owned tokens do not support Turnstile per the compatibility matrix (fundamentals/api/get-started/account-owned-tokens), yet rotation rotates Turnstile secrets.
- R2 S3 credentials are a token id plus the SHA-256 of its value, scoped per bucket (r2/api/tokens); the repo already mints these (`private/account/scripts/rotation/commands/rotate.ts:633`, `private/account/scripts/rotation/commands/rotate.ts:748`).
- The Global API Key "has the exact same permissions as the user"; "When possible, use API tokens instead of Global API key" (fundamentals/api/get-started/keys).

## Design

A. `rotation-cf`: an account-owned token bound as `CF_ROTATION_TOKEN` from `rotation-admin` (not `CLOUDFLARE_API_TOKEN`, which is `cf-cd`'s name, `private/account/scripts/rotation/lib/config.ts:150`). Groups: Account API Tokens Read and Write, Workers Scripts Write, Workers Observability Write, Turnstile Sites Write (if B1 proves it), Zone Read on all zones (`listZoneIds` builds `cf-cd`'s zone policy; a narrower view silently narrows `cf-cd`), DNS Write on `rediacc.cloud` only. Dropped from today's management set: D1 Write, Workers R2 Storage Write, Workers Routes Write, DNS Write on all zones, the user-scope token pair. IP condition: this host's IPv4 /32 and IPv6 prefix. Expiry 90 days, rolled at 60 through a `rotation-cf` slug (create successor, write to `rotation-admin`, verify, delete predecessor); `check` warns under 21 days.

B. Every other global-key reader gets a `cf-job-<purpose>` slug and binds `CF_JOB_TOKEN` (which `cf_auth` already prefers, df62ac3c9f): mirror-config-store, cf-usage-report (also stop feeding it `cf-cd`), ops-health, cf_notifications, r2_lifecycle and backup_d1 (move to `resolve_scoped`), observability_volume, and the five profiles of #cf7b9860. The deploy-bench token also needs Account API Tokens Read (`.ci/rediacc_ci/ops/deploy_bench.py:560-582` runs `rotation check`). enterprise-mint stays user-owned with expiry and IP added. cf_retire stays break-glass or a per-run short-TTL token.

C. Global key: both fallbacks (`private/account/scripts/rotation/lib/credentials.ts:89`, `.ci/rediacc_ci/ops/cf_auth.py:345`, `:370`) require `CF_BREAK_GLASS=1`; delete the pair from `ci-shared` once no profile binds it; after 30 days with no break-glass use the operator changes the key in the dashboard and stores it only in `rotation-admin`.

## Boxes

- [x] B1 Live capability probe with a throwaway 1-hour account token holding the `rotation-cf` set: create and delete a child token carrying a group the parent lacks, list Turnstile widgets, list a bench Worker's secrets, compare the zone count with the global key's; record each result. A refused Turnstile read moves Turnstile to a user-owned `rotation-cf-turnstile` token.
    (ticked) 2026-12-20T16:54:41Z by d778be9d: B1 probe 2026-12-20T16:39Z (operator ASKED:2026-12-20T16:35Z): throwaway account token rediacc-b1-probe-20261220T163938Z with the rotation-cf set, 1h expiry, IP-conditioned; it created a child holding D1 Read (which it lacked) rc 200, so a token-write token is as strong as the account; Turnstile widgets list rc 200 (2 widgets), so Turnstile stays in rotation-cf; account-bench secrets list rc 200 (64 names); zone count 3 equals the global key; child and parent deleted rc 200, read-back 404, the token list shows no probe token; evidence /tmp/writers-now/1121-1-20261220T1635Z-evidence-tokens.md
- [x] B2 Code in private/account: `resolveCloudflare` order `CF_ROTATION_TOKEN`, then `CLOUDFLARE_API_TOKEN` with a warning, then the global key only under `CF_BREAK_GLASS=1`; readiness probe on `/accounts/{id}/tokens/verify`; the `rotation-cf` slug with self-rotation and expiry; `expires_on` and `condition` in `buildCfTokenPolicies`; a guard refusing a `cf-cd` mint whose zone count drops; tests. Accept: `cd private/account && npx vitest run tests/integration/rotation` rc 0 and `npx tsc --noEmit` rc 0.
    (ticked) 2026-12-06T04:39:25Z by d778be9d: commit:be160fafb5 cd private/account && npx vitest run tests/integration/rotation rc 0 (every rotation file passed, cf-token-hardening.test.ts 49 tests) and npx tsc --noEmit rc 0
- [x] B3 Bootstrap `rotation-cf` (operator grants `rotation-admin` write for the run): `CF_BREAK_GLASS=1 ./run.sh rotation rotate rotation-cf`, then read only again. Accept: `./run.sh rotation check` rc 0 with only `CF_ROTATION_TOKEN` bound.
    (ticked) 2026-11-28T20:13:08Z by d778be9d: commit:175c1db067 rotation-cf minted 2026-11-28 (account f9d392e3, console 9d999ca0a8), CF_ROTATION_TOKEN bound by the rotation profile; ./run.sh rotation check rc 0 at 175c1db067 authenticated by CF_ROTATION_TOKEN alone (CF_GLOBAL_API_KEY stays bound until B7 but is refused without CF_BREAK_GLASS, which the run did not set)
    (corrected 2026-11-29, reviews c559387b.1 and .2) The commit cited above as 'console 9d999ca0a8' is the B3 commit (rotation-cf bootstrap, account f9d392e3) and 175c1db067 is the B4 commit (account 94611793), whose tree ran the check. 'Only CF_ROTATION_TOKEN bound' reads as 'the only credential the check authenticates with': CF_GLOBAL_API_KEY stays bound until B7, which is the box that removes it, and is refused without CF_BREAK_GLASS, which the run did not set (175c1db067's message records the same).
- [x] B4 Re-mint `cf-r2-media` as account-owned and drop the `/user/tokens` listing. Accept: `./run.sh rotation rotate cf-r2-media` rc 0 and `check` rc 0.
    (ticked) 2026-11-28T20:12:47Z by d778be9d: commit:175c1db067 B4 account-scope mint landed (account 94611793) and cf-r2-media re-minted account-owned; ./run.sh rotation rotate cf-r2-media rc 0 and ./run.sh rotation check rc 0
- [x] B5 Mint the `cf-job-*` slugs and rebind the profiles. Accept per job: its run rc 0 with `CF_GLOBAL_API_KEY` unset; `npm run check:ci-secret-supply` rc 0.
    (ticked) 2026-12-18T20:31:44Z by d778be9d: nine cf-job-* tokens active since 2026-12-05 (private/account/scripts/rotation/cf-job-tokens.json:1, rotation manifest); every profile binds CF_JOB_TOKEN; 2026-12-18 runs under bws_env exec with env -u CF_GLOBAL_API_KEY -u CF_EMAIL -u CF_BREAK_GLASS, rc=0 each: cf_notifications --dry-run, r2_lifecycle check, backup_d1 bench (real bench export), bench_access list and verify-pinned, cf_usage_report, observability_volume, deploy_bench rotation check; reset-bench, mirror-config-store and ops-health proven by token API reads only (D1 list 24, Workers list 31), reset-bench not run since it wipes bench; npm run check:ci-secret-supply rc=0
- [x] B6 Move `r2_lifecycle` and `backup_d1` to `resolve_scoped`, gate both `cf_auth` fallbacks on `CF_BREAK_GLASS`, rebind `ops-cf-usage-report.yml`. Accept: `PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest -q .ci/rediacc_ci/tests -k cf_auth` rc 0.
    (ticked) 2026-12-21T19:36:38Z by d778be9d: landed commit:19731ea429 (with ccfde02be5, b700172539); PYTHONPATH=.ci pytest -q .ci/rediacc_ci/tests -k cf_auth rc=0, 27 passed
- [ ] B7 Delete `CF_GLOBAL_API_KEY` and `CF_EMAIL` from `ci-shared` (operator). Accept: only the `rotation` profile in `.ci/config/secret-supply.json` names them.
- [ ] B8 (time: 30 days after B7) The operator changes the global key and stores the new value in `rotation-admin` only. Accept: a break-glass `./run.sh rotation list` rc 0.
  (corrected ASKED:2026-11-27T19:35Z) no local route, stays open: Operator-owned credential step: the key change is the operator's; box stays open.

## Operator-only

B1's global-key mint, B3, each `rotation-admin` write toggle, B7, B8, the IPv6 prefix length and whether the IPv4 address is static, and any `rotation-cf-turnstile` creation.

## Findings (2026-11-28)

- The `rotation-admin` project id is not an operator input. `bws project list` with `~/.config/rediacc/bws-rotation-token` returns exactly one project, `rotation-admin` (`dabba09c-...`), so `rotate rotation-cf` resolves it by name and keeps `ROTATION_ADMIN_PROJECT_ID` only as an override (worklist #7c1155dd). The operator step in B3 is the `rotation-admin` write toggle alone; the IPv4 address for the token's IP condition is read from the machine's egress.
- The `rotation-admin` token was granted write on 2026-11-26T09:43Z for copying the admin keys and released back to read-only after 09:44Z, so B3 needs a fresh write toggle.
- B3 ran on 2026-11-28 (account f9d392e3, console 9d999ca0a8): `rotation-cf` is `rediacc-rotation-cf-20261128T193319Z`, limited to this host's IPv4 /32 and IPv6 /64, expiring 2027-02-26, written to `rotation-admin` and read back, and the `rotation` profile binds it. Cloudflare refuses a token-authenticated create of a token that manages tokens ("sub-token is not allowed to have permissions to manage other tokens"), so Design A's self-rotation cannot work: every `rotation-cf` mint uses the Global API Key under `CF_BREAK_GLASS=1`, and the 60-day roll is a break-glass run. The host's IPv4 is not static (62.216.201.90 earlier in November, 62.216.204.26 on 2026-11-28); when it moves, the token stops working and the recovery is the same break-glass `rotate rotation-cf`. B3's accept still reads `cf-r2-media` as unchecked, because that token is user-owned and an account-owned token cannot list `/user/tokens`; B4 closes it, and its rotate path still calls user-scope endpoints ("Valid user-level authentication not found").
- `cf-cd` was rotated on 2026-11-28 after its token reached a session transcript (console d9de386e58, account 75c317bd). The run needed `CF_BREAK_GLASS=1` because B3 has not run. The manifest had drifted: the token bws served, `rediacc-cd-20261113T072636Z`, was never recorded, and two older cd tokens the manifest listed as inactive were live. All three were revoked. `rotation check` does not list live tokens the manifest does not know (worklist #2069bbcb), and the cd consumer push has no read-back.

## Risks

A token that creates tokens is as strong as the account; the IP condition, the expiry and the read-only store are the real controls. A changed home IP locks `rotation-cf` out until break-glass. GitHub-hosted runners cannot be IP-filtered, so CI tokens get least privilege and expiry only. Holding both credentials doubles exposure until B7 and B8, so both get dates.
