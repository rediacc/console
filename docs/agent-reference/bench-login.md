# Headless bench login (`npm run login:bench`)

`npm run login:bench` logs the `eu-bench` rdc config into https://bench-eu.rediacc.cloud with the operator's own bench account, with no prompt and no browser (operator order 2026-10-27). It is bench only. Edge and stable keep human login, and no profile binds an account for them. The WebAuthn relying party is the host, so a passkey registered on `bench.rediacc.cloud` does not work on `bench-eu.rediacc.cloud`; the login uses the password and the TOTP seed, never a passkey.

## Whose step it is

Running `npm run login:bench` is an agent's own step, never the operator's (operator order 2026-10-30). It is the remedy whenever an `eu-bench` command answers that the login is "tied to another network address", that the IP address changed, or "Not logged in": run it, then rerun the command. The CLI's own text for that error tells a human to type an authenticator code in an interactive terminal; for `eu-bench` that code is derived from the vault, so nobody is asked for it.

Four places carry this so a session does not have to remember it:

- `rediacc_ci.ops.live_proof record` runs `npm run login:bench` once when an `eu-bench` step fails that way, retries the step, and names the remedy if the login itself fails.
- The trapguard rule `bench-login-is-the-agents-step` (`.claude/hooks/trapguard/dispatch.py`) adds the remedy to the context after any `./rdc.sh --config eu-bench` call that printed the error.
- `block_settled_questions` refuses an AskUserQuestion asking the operator for an `eu-bench` authenticator code or login.
- A bench token refused for a changed IP (TOKEN_IP_MISMATCH) rebinds itself: `./rdc.sh` exports `REDIACC_IP_REBIND_CODE_COMMAND` for `eu-bench`, `us-bench`, `asia-bench` and `bench`, and the CLI runs `.ci/rediacc_ci/ops/rebind_code.py` (executable, spawned by path) for the code, which it derives from the region's bench root TOTP seed in the vault, then retries the refused request.

The operator's door is narrower: a value still holding `PLACEHOLDER-operator-fills`, or a dead `bws` machine token (see `.ci/config/bws-rotation-notice.txt`).

## All three regions at once

The operator is the only admin and user of the bench (ruling 2026-11-29), so a new public IP is registered for eu, us and asia together. `npm run login:bench -- --all-regions` logs the three in, each as its own child under its own `bench-login-<region>` profile, continues past a failed region, and exits 1 naming every region that failed. It takes no other argument. A single-region `npm run login:bench -- --region <r>` compares the public IP with the one the last fully successful run recorded in `.ci/cache/bench-login/ip.json` (addresses only, untracked, one file per tree) and, when it changed, logs the other two regions in as well; the new address is recorded only when all of them succeeded, so a failed rerun repeats the fan-out. With no record there is nothing to compare. `RemoteTokenRefreshError: ... tied to another network address` on any bench config is answered by `npm run login:bench -- --all-regions`. Edge, stable and production configs keep human login.

## What it does

`rediacc_ci.ops.login_bench` runs these steps in order and stops at the first one that fails, naming it (exit 1):

1. Refuses any server other than `https://bench-eu.rediacc.cloud` and any config other than `eu-bench` (a named error, exit 2), before any credential is read.
2. Re-executes under the `bench-login-eu` Bitwarden profile through `rediacc_ci.core.bws_env exec`.
3. Refuses a value that is unset or still the placeholder `PLACEHOLDER-operator-fills`, naming the Bitwarden entry and its id (exit 2).
4. Refreshes the bench IP allowlist with `rediacc_ci.ops.bench_access add-current`, which binds its own `bench-access` profile.
4b. Takes the exclusive lock `~/.cache/rediacc/bench-root-login.lock` (also taken by `bench_store.sign_in`, so every tool that signs in as the bench root serializes on this host) and, when the config's token already answers `rdc auth status` and is bound to the store's org, reuses it (`--force` logs in anyway). The lock file records the last TOTP window used per seed, and a run never submits a second code from the same window.
5. Derives the six-digit TOTP code in memory (`rediacc_ci.ops.totp`, RFC 6238, HMAC-SHA1, 30 s, 6 digits) and runs `./rdc.sh --config eu-bench auth login --server https://bench-eu.rediacc.cloud`.
5b. Pins the org (incident 84b38ccf). A user in several orgs is bound to the org of their newest session and the headless CLI login cannot name one, so every login landed in the agent org ("Agent bench") instead of the org that owns the config's store. The login child gets `REDIACC_LOGIN_ORG` set to the store's org from `.ci/config/bench-store-orgs.json` (eu: `35eb74dc-f9b7-baed-363f-ab09c20f9c71`, store `c7b1e776`; a region with no entry pins nothing), which the CLI sends as `?orgId=` on `/auth/login` and `/auth/2fa/verify` (`rdc auth login --org <id>` does the same by hand). When `api-token-<config>.json` then records another org, the run exits 1 before `vault enable`. A `store_mismatch` refusal from the CLI names `rdc auth login --org <owner-org-id>`.
6. Always runs `./rdc.sh --config eu-bench vault enable --machine-secret <REDIACC_MACHINE_SECRET_ID> --api-url https://bench-eu.rediacc.cloud` with `REDIACC_MACHINE_SECRET` in the child environment: the id rides argv, the secret never does, and the secret's scope names the store entry, so no `--config-id` is passed. `vault status` is not consulted first, because it reports connected even when this device has lost its key for the store. Exit 0 is done (a first link, or this device enrolled again against the same store); exit 2 is done only when the output says the config is linked and this device can already open it; any other failure exits 1 naming the step.
7. Prints `./rdc.sh --config eu-bench vault status`.

## The secrets

The `bench-login-eu` consumer in `.ci/config/secret-supply.json` binds five Bitwarden entries, mapped by id in `.ci/config/bws-secret-map.json`. The bench entries carry the region in their store name (`BENCH_ROOT_PASSWORD_EU`, `BENCH_ROOT_TOTP_SEED_EU`, `REDIACC_MACHINE_SECRET_ID_BENCH_EU`) and the profile maps each onto the unsuffixed name the tool reads. Config-store enrollment uses ONE machine secret for every config (operator ruling ASKED:2026-11-24T13:43Z), so `REDIACC_MACHINE_SECRET` has no region suffix; the account server gives each store's mint its own id, so the id does:

| Name | Holds | Reaches the CLI as |
|---|---|---|
| `ROOT_EMAIL` | the root address, the same on every environment | `REDIACC_LOGIN_EMAIL` |
| `BENCH_ROOT_PASSWORD_EU` | the eu bench root password (its own, not the production one) | `REDIACC_LOGIN_PASSWORD` |
| `BENCH_ROOT_TOTP_SEED_EU` | the base32 TOTP seed of the eu bench root, server-generated and written back by the re-enrol path | `REDIACC_LOGIN_TOTP`, the derived code only |
| `REDIACC_MACHINE_SECRET` | the one shared `RM1-` machine secret every config enrolls with | `REDIACC_MACHINE_SECRET` |
| `REDIACC_MACHINE_SECRET_ID_BENCH_EU` | the eu bench store's id for that secret, scoped to the `eu-bench` config | the `--machine-secret` argument (an id, not a secret) |

Every secret travels by name in a child's environment. None is put on argv, printed or logged, and each `rdc` child receives only the values its own step needs. `RDC_DEV`, `REDIACC_CONFIG`, `REDIACC_TOKEN` and `REDIACC_ACCOUNT_SERVER` are dropped from every child, so an inherited dev selection cannot point the login at another server or config. The allowlist child receives none of them.

## One bench per region

The us and asia benches (`us-bench`, `asia-bench`, hosts from `regions.json` `bench`) log in with `npm run login:bench -- --region us|asia`. Each bench, the eu one included, keeps its own root password, TOTP seed and machine-secret id, named with the region suffix and bound by a region profile under the names `login_bench` reads, beside the one shared `REDIACC_MACHINE_SECRET`:

| Profile | Entries |
|---|---|
| `bench-login-eu` | `ROOT_EMAIL`, `BENCH_ROOT_PASSWORD_EU`, `BENCH_ROOT_TOTP_SEED_EU`, `REDIACC_MACHINE_SECRET`, `REDIACC_MACHINE_SECRET_ID_BENCH_EU` |
| `bench-login-us` | `ROOT_EMAIL`, `BENCH_ROOT_PASSWORD_US`, `BENCH_ROOT_TOTP_SEED_US`, `REDIACC_MACHINE_SECRET`, `REDIACC_MACHINE_SECRET_ID_BENCH_US` |
| `bench-login-asia` | `ROOT_EMAIL`, `BENCH_ROOT_PASSWORD_ASIA`, `BENCH_ROOT_TOTP_SEED_ASIA`, `REDIACC_MACHINE_SECRET`, `REDIACC_MACHINE_SECRET_ID_BENCH_ASIA` |

Each profile also binds its store's recovery code (`BENCH_STORE_RECOVERY_CODE_<R>`) as optional; `login_bench` does not read it. A store's recovery slot is the one headless way to unwrap its key, which minting a machine secret needs: `POST /configs/bootstrap-session` (`method: recovery`), then `POST /configs/machine-secrets` on an elevated session with the CEK wrapped under the shared secret. Minting the shared secret for a new store follows that path and stores the id the server answers as `REDIACC_MACHINE_SECRET_ID_<SCOPE>`.

`deploy-bench-eu|us|asia` and `backup-push-bench-eu|us|asia` bind the region's `ACCOUNT_CONFIG_SERVER_KEY_BENCH_<R>`, `ACCOUNT_BACKUP_STORE_KEK_BENCH_<R>`, `ACCOUNT_BACKUP_S3_*_BENCH_<R>` and `BENCH_ROOT_PASSWORD_<R>`; the rest of each set is shared by every bench. The region entries are `optional` in those profiles until box L1 of `agent/plans/PLAN-multi-region-bench.md` writes them to the store. `WK_BENCH_ORIGIN` in `.ci/config/well-known.env` is the eu bench's origin; the other benches' hosts come from `regions.json`.

`PYTHONPATH=.ci python3 -m rediacc_ci.ops.totp` runs the RFC 6238 Appendix B self-check and, with `BENCH_ROOT_TOTP_SEED` set, confirms the seed decodes. It prints only `ok` lines, never the seed or a code.

## A store the agent can open (`bench_store`)

Config storage opens only with a slot secret, so no root or admin token opens a store, and a stale `BENCH_STORE_RECOVERY_CODE_<R>` leaves the UI crawl and every agent looking at locked config pages (operator ask 2026-11-30: bench needs no operator step to unlock). `rediacc_ci.ops.bench_store` closes that gap without touching any existing store:

- `PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_store status --region eu` signs in as the bench login user and reports whether the stored code opens a store that user reaches: the one a provision recorded, else every store holding a recovery slot for the user. The probe is `POST /configs/bootstrap-session` (`method: recovery`) and a local unwrap in a `node` child that reads the code on stdin. The server records each probe as a recovery-code use and notifies the store's members once; nothing else changes. Exit 0 opens, exit 1 does not (or no code is bound).
- `... bench_store provision --region eu [--dry-run]` stops at exit 0 when the code already opens a store. Otherwise it picks the first owned org named `Agent bench` (then `Agent bench 2`, ...) with no store, or creates the next one (a refused create exits 3: no org slot left), elevates the session through the reauth mail, runs the portal's own setup in Chromium with the PRF virtual authenticator (`private/account/e2e/scripts/bench-store-setup.ts`), seeds the console fixture config through the recovery slot, and writes the kit's code to `BENCH_STORE_RECOVERY_CODE_<R>` with `bws_env store-from-env`. The code passes only through a 0600 file in a 0700 temp directory that is deleted, then the writer's environment. An org that already holds a store is never reused, and no store is rotated or deleted.
- The provision records the org in `.ci/cache/bench-store/<region>.json` (untracked, one per tree: the org id in full, which the crawl selects the org by, and the store id cut to 8 characters). `private/account/e2e/tests/30-crawl/playwright.crawl-live.config.ts` reads it and starts the browser in that org, where the `BENCH_STORE_RECOVERY_CODE` the `bench-login-<r>` profile binds opens the store.
- `--dry-run` signs in and reads only: no allowlist change, no Terms acceptance, no recovery probe, no org, store, Bitwarden write or state file.
- `npm run login:bench` is unchanged: `vault enable` keeps enrolling the `eu-bench` config with the machine secret scoped to its existing store, which holds the hostinger backup config. Moving that config to the agent store would need a machine secret minted there and is not done.

## Test persons (`bench_persons`)

Each bench can hold nine test persons, one per kind of account and role. `rediacc_ci.ops.bench_persons` makes them through the routes that people and the root user have anyway, and refuses every host that is no bench.

| Key | What the person is |
|---|---|
| `owner`, `admin`, `member` | the three roles of the organization "Test persons"; owner and admin have two-factor |
| `team-admin`, `team-member` | members of it, admin and member of its team "Test team" |
| `partner-admin`, `partner-sales`, `partner-technical` | the three partner roles of "Test partner", an approved partner |
| `outsider` | an organization of its own, in neither of the two |

Every command is `PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_persons <verb> --region eu|us|asia`:

- `plan` (the default) prints per person what is missing and changes nothing.
- `apply --write` makes it. A run after a break goes on where the last one ended. An address that the server knows and the stored value does not is refused by its key.
- `check` signs each person in and compares role and team: `yes`, `waits` with the time, or `no` with the reason. Exit 0 when all nine are right, 3 when only waiting is left, 1 otherwise.
- `rotate --write` gives each person a new password. Old and new stand in the store side by side until the new one has signed in.

**Two waits of the server are kept.** It admits 5 sign-ups an hour from one address, so `apply` ends with exit 3 and the time from which a second run goes on. It gives an admin role on an authenticator code only after 24 hours, which begin with the first run.

**The value.** `BENCH_PERSONS_EU`, `BENCH_PERSONS_US` and `BENCH_PERSONS_ASIA` hold address, password and two-factor seed per key as JSON, in OpenBao alone. `check` needs the test door only. `plan` signs in as root and needs the test door too. `apply` and `rotate` write the value and need the production door. The computer's address must be on the bench allowlist (`rediacc_ci.ops.bench_access add-current`).

**Mail.** The addresses are `person-<key>-<region>@test-persons.rediacc.cloud`. The bench sends mail to `rediacc.com` and `rediacc.io` only and copies every mail into `captured_emails` first, so no mail to a person leaves and every code can be read. `apply` reads both settings from the wrangler file and stops when they no longer hold. The one mail that does leave is the notice about the partner application, which goes to the bench's own contact address.

**The smoke run for partners** (`private/account/docs/runtime/partner-smoke.md`) takes sessions, not passwords. Sign in as `owner` for its "buyer" and as `partner-admin` for its "partner", and give it the cookies on stdin. Its parts `referral` and `refer` also need persons with a mail domain of their own each, which these nine do not have.

## Bench carries hostinger production data: reset guard, pins, escrow

Hostinger, a production machine, backs up through the eu bench, so the bench holds the only off-site copy of its repositories once the first bench snapshot commits (`agent/plans/PLAN-hostinger-to-bench.md`). Four controls keep a bench wipe, an allowlist expiry or a lost config from costing that copy.

- **Reset guard.** `.ci/config/bench-production.json` lists each protected `{subscription_id, region, machine, reason, plan}`. While an entry names a region, `rediacc_ci.ops.reset_bench` refuses every mode for it (`--yes`, `--d1-only`, `--r2-only`) with exit 2 before any credential is read, the drills' cleanup refuses to delete a listed subscription's rows, and a bench signer of that region is not stopped. The wipe fails closed: it also exits 2 while the list is empty or unreadable (an unarmed guard; on 2026-11-27 an empty list let `--yes` wipe the eu bench D1), when the database or a bucket the wipe empties is not bench-named or is bound by a production `wrangler.<region>.toml`, and when the live D1 holds any `backup_manifests` row or that read fails. There is no override flag: un-protecting is a reviewed commit that removes the entry (`.ci/rediacc_ci/ops/bench_production.py`).
- **Pins.** `.ci/config/bench-access-pinned.json` lists hostinger's IPv4 and IPv6 /64 as entries that never expire, are never evicted and sit outside the five-address cap of the bench WAF rule. Every mutating `bench_access` run writes a missing pin back, `remove` and `clear` refuse them, and `PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_access verify-pinned` (read-only) exits 1 when one is absent from the live rule.
- **Escrow.** A copy of every app's disk key stands in the operator's own Bitwarden vault, as hidden fields of one existing entry (operator ruling 2026-12-24T10:22Z). `./run.sh escrow` compares it with the `eu-bench` config, asks once, writes what is new or changed and reads it back; `./run.sh escrow --check` only compares. A person runs both in a terminal window that no agent session started: the CLI shows no agent a repository credential, and the tool refuses one the same way. The tool unlocks the vault itself and locks it again, only ever adds fields, and leaves the rest of the entry as it was. An agent runs `./run.sh escrow status --names`, which reads no key and no vault: it exits 1 and names the apps newer than the last copy, and then the operator is asked for a run. A key changed under an old name shows only in `--check`.
- **Config import.** `rdc config import-machine <machine> --from <config> [--dry-run] [-o json]` copies a machine, its repositories and their bound strategies from another config into the active one, naming entries only; a second run reports no change.

The data-loss rule behind them: the old eu buckets and the old config's token stay until the first scheduled bench run is verified after a store verify and a restore test of every repository.

### Restore on a new machine from the Bitwarden entry

Steps 1 to 3 need nothing but a browser.

1. Open the vault at vault.bitwarden.com or in the app, and open the hostinger entry.
2. Find the custom field `rediacc key <repository>:<tag> (since <date>)`; of several for one app, the newest date is the key in use and the older ones are history.
3. Reveal and copy its value, `guid=<GUID> key=<key>`: the GUID names the disk image and its backups, the key opens them.
4. Install `rdc` and make a fresh config: `rdc config init rescue`.
5. Set the SSH key the machine accepts with `rdc --config rescue config ssh set --key <path>`.
6. Add the machine: `rdc --config rescue machine add hostinger --ip <address> --user <user>`.
7. Start `rdc --config rescue config field set --pointer /resources/repositories/<repository> --new -`, which reads from the terminal, so the key stays out of the shell history.
8. Paste one line, `{"grand":"<tag>","placement":{"machine":"hostinger"},"tags":{"<tag>":{"repositoryGuid":"<GUID>","credential":"<key>"}}}`, then press Enter and Ctrl-D; `grand` is the tag that is no fork, and it must be there or the config no longer loads.
9. Repeat steps 7 and 8 per app, with every tag of one app inside the same `tags`.
10. Run `rdc --config rescue config reconcile`, then `rdc --config rescue machine status hostinger`: the apps are there and can be started or restored.

## Bench signs licences with the production key

Bench signs licences with the PRODUCTION ED25519 pair (operator ruling 2026-10-27, "Bench signs with production key"). The `deploy-bench-eu` profile binds `ACCOUNT_ED25519_PRIVATE_KEY` and `ACCOUNT_ED25519_PUBLIC_KEY` from the same unsuffixed entries the edge and stable `account-secrets-*` profiles bind, fingerprint `fb37f1ae16f8b7c0` through `rediacc_ci.release.renet_key_gate.key_fingerprint`. A released renet bakes the production public key, so it verifies a bench licence.

The X25519 pair stays DEV. It is the E2E envelope key, not the licence signer, and every bench config already carries the DEV X25519 public key as its account `e2ePublicKey`; moving the pair would fail every bench response with "Decryption failed". The JWT secret and the server API key stay DEV as well.

The `deploy-proxy-bench-eu` profile binds the production ED25519 public key too, so the renet the bench proxy image builds verifies a production-signed bench licence; the bench proxy was redeployed with it on 2026-10-27 (version 5622d50c).

A TOTP step is accepted once per user (account 8c656b6). Two runs that log in within the same 30 s step collide: the second is refused "Invalid verification code". Nothing waits automatically: a caller that runs a second TOTP-using command right after `npm run login:bench` (for example `rdc vault refresh`) must itself wait for the next 30 s step before computing the codes, or it is refused before anything is written.

## Stable and edge root

Stable and edge share one production root, and `/auth/login` there answers 400 "Captcha verification required", so the agent path is the root API token kind (`private/account/CLAUDE.md` *Root API token*). The operator mints `ROOT_API_TOKEN_EU` once in the portal at `/account/admin/root-tokens`, and the `root-login` profile binds it with `ROOT_TOTP_SEED`. `ROOT_EMAIL` and `ROOT_PASSWORD` are optional there, read only by `--password`. The bench root keeps its own password and seed.

`PYTHONPATH=.ci python3 -m rediacc_ci.ops.root_login --target stable|edge --region eu` runs token mode: it refuses an unset, placeholder or non-`rdr_` value (rc 2, naming the entry), opens a token session with a code derived from the seed in memory, and prints `root session opened (<target> <region>, token, session until HH:MMZ, token expires in N days)`. A session lasts 10 minutes.

- **Refresh path.** The token binds to one IPv4 address and one IPv6 /64. When the address changes (the nightly change), `session` answers 403 `ROOT_TOKEN_IP_MISMATCH`; the tool then calls `bind` with a code, waits for the next 30 s step (the account spends a code once), opens the session again and prints `ip rebound (<family>)`. A bind from the address already bound spends no code. At most 6 binds per 24 h per token.
- **Flags.** `--check` makes no request and validates the vault values. `--probe stats|audit` makes one read-only GET. `--control` proves two refusals live: a session-less call answers 403 `ROOT_TOKEN_SESSION_REQUIRED`, and `/auth/login` without a captcha token still answers 400. `--rotate` (or `ROOT_LOGIN_AUTOROTATE=1` with fewer than 14 days left) mints the successor and stores it in the same `ROOT_API_TOKEN_EU` entry; the server rotates a token once, so when Bitwarden did not take the successor, the old one ends in about an hour and a new token is minted in the portal. `--password` is the older sign-in.
- **Region rule.** Tokens live in one regional database, so the eu token is `ROOT_API_TOKEN_EU`. `--region us|asia` is refused with the entry name its token would take (`ROOT_API_TOKEN_US`, `ROOT_API_TOKEN_ASIA`).
- **The one operator step.** Minting needs the root cookie session, a fresh step-up and TOTP enabled on the root user, so the operator mints the first token in the portal and stores the value as `ROOT_API_TOKEN_EU`. After that the tool rotates it on its own for up to 365 days from the first mint; past that, the operator mints again. Disabling 2FA on the root user revokes every root token.
- **Honest limit.** Whoever holds both `ROOT_API_TOKEN_EU` and `ROOT_TOTP_SEED` can rebind, so the binding protects against the token value leaking alone, and every bind is audited (`root_token.ip_bound`).
