# Cloudflare spend guards

Lookup material for the guards from `agent/plans/PLAN-cloudflare-spend-guard.md`. `.ci/config/cf-spend-guard.json` is the one source of thresholds: the notification limits, the weekly report ceilings and the sampling ceiling each read it. The registered thresholds (the notification limits and the report ceilings) change through `npm run settings -- set <id> <value> --reason '<why>'`, never by a hand edit, and `npm run settings -- list` shows each id with every copy. The sampling ceiling is not registered and is edited in the JSON. A changed notification limit is then applied with the `cf_notifications` command below.

| Guard | Where | Reads | Fails on |
|---|---|---|---|
| Usage notifications | `.ci/rediacc_ci/ops/cf_notifications.py` | `notifications.products` | a product Cloudflare refuses (exit 1) |
| R2 lifecycle backstops | `.ci/rediacc_ci/ops/r2_lifecycle.py` | rules in code | a missing, drifted or planted rule (`--check`, exit 1) |
| Weekly usage report | `.ci/rediacc_ci/ops/cf_usage_report.py`, `.github/workflows/ops-cf-usage-report.yml` | `report` | an item over a ceiling or the maintenance log line (exit 1), an unreadable source (exit 2) |
| Sampling gate | `.ci/scripts/quality/check_worker_observability_budget.py` | `worker_observability` | a Worker over the ceiling or with no explicit rate (exit 1) |
| Leftovers report | `.ci/rediacc_ci/housekeeping/cf_leftovers.py` | `.ci/config/cloud-inventory.json` | an unreadable listing or a missing `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`; under `--check`, a finding off the baseline |

## Usage notifications

`cf_notifications` makes the account's `billing_usage_alert` policies match `notifications.products`: one policy per product, named `spend-guard:<product>`, emailed to the operator address (`WK_OPERATOR_EMAIL`). It upserts by name, deletes a `spend-guard:` policy the JSON no longer names, and a second run on an unchanged JSON prints `0 change(s)`.

```bash
PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile rotation -- \
    env PYTHONPATH=.ci python3 -m rediacc_ci.ops.cf_notifications --dry-run   # drop --dry-run to write
```

Limits (per billing cycle, in the product's base unit):

| Product | Limit |
|---|---|
| `worker_requests`, `worker_standard_request` | 20,000,000 requests each (both are set because the billed line item is undocumented) |
| `worker_standard_cpu_ms` | 60,000,000 CPU ms |
| `r2_storage` | 5,000,000,000,000 bytes (operator `/r-ask` 2026-10-30, "let's make it 5TB"; the earlier 200 GB alert sat below the hostinger backups) |
| `r2_class_a_operations` | 2,000,000 |
| `r2_class_b_operations` | 20,000,000 |

One more policy, `spend-guard:ai-gateway-budgets`, mails when a budget of an AI gateway reaches 50 or 80 percent. The amounts and shares are the `budgets` of `.ci/config/ai-gateway.json`, applied by `rediacc_ci.ops.cf_ai_gateway`, whose module `rediacc_ci.ops.cf_ai_budgets` owns the shares and writes them as gateway policies; `notifications.ai_gateway_budgets` keeps the mail.

### Spending limits of the AI gateways

Each gateway has its own entry under `budgets`:

- `everyone` limits all calls of the gateway together. Shared servers and benches, which send the word `shared` or `bench` as `company_id`, are under this one alone.
- `per_company` limits each company on its own, the same amount for all. One policy splits the budget by the `company_id` of the call, so the number of companies does not matter.
- With `per_company` comes the policy `unknown-company`. It refuses a call that names no company, or something that is neither a company id nor one of the two words.

Give a gateway `per_company` only when every proxy that uses it sends the id. Before that, the block stops all its calls. For a production gateway that means: deploy the shared proxy and every company proxy of the region first.

What the limits cannot do (seen on `rediacc-bench`, or read on Cloudflare's policies page, 2026-12-24):

- They are not absolute. A call counts when it is over, so parallel calls overshoot, and calls go through when Cloudflare cannot read the spend. The credit ledger is the real limit.
- One company cannot be given a higher limit yet. A second, higher policy for its budget changed nothing in 15 minutes.
- A limit stops a customer who still has paid credits. The daily one starts again at 00:00 UTC, the monthly one on the first of the month.
- A change takes up to 15 minutes to reach every call.

Apply with `PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile ai-gateway -- env PYTHONPATH=.ci python3 -m rediacc_ci.ops.cf_ai_gateway`; `--check` compares and writes nothing.

When a limit is spent, the chat says that a safety limit on our side was reached and that the credits are not used up (`ai-limit-reached`). A rate limit has its own answer (`ai-busy`).

### Credits of a company

`./run.sh enterprise credits <company>` grants, refunds and lists the AI credits of an Enterprise company. No root user on the company's server is needed.

- Bought: `--credits 100000 --invoice RDC-EU-2026-0012 --line 1 --by <who>`. A line is granted once, in the whole registry. 1,000 credits cost 1 USD.
- Without an invoice: `--credits 5000 --reason "Welcome" --by <who>`. The customer reads the reason on the credit page.
- The unused part back: `--refund <key> --reason <text> --by <who>`. The key is in the output of the grant and of `--list`.
- When the server did not answer, the command names `--repeat <key>`, which finishes the same grant and never doubles it.

Who, how much, what for and when is recorded in the company registry. Before a grant the tool adds up the credits of all customers and refuses to pass 90 percent of the provider top-ups recorded on the shared servers (`/account/admin/ai-credits`). It does not check that the invoice is paid.

### The nightly check of a company

The gateway log holds the calls of every company of a region, and the token that reads it cannot be narrowed to one. So no company Worker holds that token. The Worker `ai-costs-<region>` (benches: `ai-costs-bench-<region>`, `workers/proxy/src/ai-costs.ts`) reads the log and answers a company with its own calls only:

- The company is named by the service binding's props, which the deploy writes. No argument names one.
- An answer is one page of one finished UTC day, at most ten days old. It holds the reservation, the organization, the cost and whether the call failed. It holds no user, conversation or text.
- The Worker has no public address.

The company's account Worker reaches it through the binding `AI_COSTS`, which `rediacc_ci.enterprise.configs` writes from the same company id as the proxy's `AI_COMPANY_ID`. A deploy is refused when either names another company, or when the binding is missing.

Each night the company's server reads the day before, compares each call with the credits it charged and refunds an overcharge. A day whose log could not be read, or not to its end, counts as not checked and is taken again for seven nights if calls were charged on it. A server without the binding says that it cannot check.

After the run it reports the last day really checked to ops-health, as `cron-ent-ai-costs-<key>`. The time of the report is the end of that day. So it turns red 52 hours later, after two missed nights, whether the check fails or the company stops reporting. The mail comes with that morning's digest. Bench companies report nothing.

Order for a region: deploy ops-health first (it must know the new source), then `ai-costs`, then the companies.

Deploy it before the first company config that binds it, because wrangler refuses a binding to a Worker that does not exist: `PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile deploy-ai-costs -- env PYTHONPATH=.ci python3 -m rediacc_ci.deploy.deploy_ai_costs --target <region>|bench-<region>`.

### An organization withdraws its consent by email

An organization may write to us instead of using the portal. On our servers a root user withdraws it on the organization's page in the admin area. For a company with a server of its own: `./run.sh enterprise ai-consent <company> --withdraw --asked-by <who> --reason <text> --by <who> --bao-path enterprise/<company>`. Both ask who wrote and why, and the ledger refuses every call from then on. The credits stay. Nobody of us can accept the text for an organization, and no email goes out about the withdrawal: whoever withdraws answers the person who asked.

The text is in the account server alone, since this repository is public. It is taken from the file of the legal texts by `npx tsx private/account/scripts/import-ai-consent.ts <file>`. A changed word is a new version: raise `AI_CONSENT_VERSION` first. The version may go to production only once `.ci/config/rediacc-ai.json` names who called it final.

### Old entries of the gateway logs

Cloudflare keeps the logs of our AI gateways until somebody deletes them. An entry holds the organization, the reservation and the company of a call, but no user and no conversation. The `ai-costs` Workers delete what is older than 21 days, every night at 05:43 UTC (`workers/proxy/src/ai-log-cleanup.ts`). The check of the costs reads ten days back.

- Each region cleans its own gateway. `ai-costs-bench-eu` cleans the one all benches share.
- The Worker needs a second secret for it, `AI_LOG_CLEANUP_TOKEN`. The deploy uploads it when it is bound and otherwise leaves the one Cloudflare has. It never goes to GitHub.
- Each reports to ops-health as `cron-<region>-ai-logs` (`cron-bench-eu-ai-logs`). A failure is red, and so are two days without a report. Before the first report ops-health expects nothing, so look for it after the first deploy.
- `ai-costs-eu` also watches the account. It is red while the gateway `default` holds an entry: a call of ours named no gateway and went past our budgets. It is red too while a gateway exists that `.ci/config/ai-gateway.json` does not name.

By hand, with the same code: `PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile ai-gateway-logs -- npx tsx scripts/ops/ai-gateway-logs.ts`. It counts and changes nothing. `--delete --gateway <id>` deletes.

When `default` is red, find the caller first: the report names the time of the newest entry, and the entry in Cloudflare's dashboard names the model. Then clear it with `--gateway default --days 0 --delete`.

### When a provider refuses us or is down

After each AI call the proxy tells the account server how the provider answered (`CreditLedgerGate.reportProvider`), in fixed words: no text, no id, no key. The account server keeps the state (`workers/account/src/provider-health.ts`) and posts a change to ops-health with the token it already has. The mail comes with the next run of ops-health, at most ten minutes later, as an emergency. A second mail says that it is over.

| Source | Red when | Over when |
|---|---|---|
| `ai-account-<provider>-<region>` | the provider or the AI gateway refuses our account, at the first refusal | a call sent after the last refusal is served |
| `ai-outage-<provider>-<region>` | five calls in a row fail over at least a minute (5xx, no answer, a stream that breaks off) | two calls in a row are answered |

- The mail names the reason: no credit, a spend limit, the key, its rights, a disabled organization, the gateway, or a spent budget of the gateway.
- Without calls nothing can show that a refusal is over. So after a top-up make one call. Until then the mail comes once a day for a week.
- An Enterprise company's server reports as `ai-account-<provider>-ent-<key>`, about its own calls alone. A bench reports as `bench-ai-...` and waits for the daily digest. A bench company reports nothing.

Deploy ops-health first, then the account servers, then the proxies. A proxy whose account server does not know the report yet serves calls as before.

To raise one, run `npm run settings -- set cf.<id> <value> --reason '<why>'` (ids from `npm run settings -- list`, for example `cf.workers_requests_month`), then run the command above without `--dry-run`. The API accepts only the product names it lists (`products_accepted_by_the_api` in the JSON). A name it refuses answers `17106 Invalid product selection.`, prints `UNAVAILABLE <product>` and fails the run.

Two products have no alert: Workers Observability (ingestion and storage) and Containers. Every candidate name was refused on 2026-10-23, and the evidence sits under `notifications.unavailable`. They print `UNAVAILABLE <name> (recorded ...)` on each run without failing it. Their fallbacks:

- The account-level `Default budget alert (auto-created)` (`billing_budget_alert`, 10 USD total spend, not managed here) covers both in dollars.
- Containers: the weekly report below, and the instance cap in `check_proxy_cost_guard.py` (`MAX_INSTANCES_BUDGET`, 25 per deployable config, one config per target).
- Observability: the weekly report's log and sampling checks, and the sampling gate.
- Dashboard path, for a product the API cannot create or to inspect a policy: Dashboard > Notifications > Add > Usage Based Billing. A product Cloudflare starts offering there is added to `notifications.products` and applied with the command above.

## Sampling decision table

Decision T2 of the plan (set `head_sampling_rate` and `persist` per config) is still open: no config has been changed. The measured basis and the ruling in force:

- T4 measured total Worker telemetry at about 0.9 percent of the 50 GB included ingestion allowance (item `c0b8fc69`). Operator ruling `ASKED:2026-10-26T05:02Z`, "Keep 1 everywhere": no Worker samples below 1; revisit if volume crosses 25 percent. This is `sampling_ceiling` 1 with an empty `sampling_exempt` in the JSON.
- Every enabled `logs` and `traces` signal under `workers/*/wrangler*.toml` currently carries `head_sampling_rate = 1` and `persist = false` where checked, with data exported by OTLP destination. No config sets `persist = true`, and `persist_disallowed` lists `workers/*/wrangler*.toml`.
- The plan's earlier target (0.1 for stable account and www traces) was written before the measurement and is superseded by the ruling unless T2 closes otherwise. This table is rewritten when T2 records its per-config decision.

No rate goes below 1 while that ruling stands; lowering one needs a new operator ruling first, after which only the config changes. To raise a rate above `sampling_ceiling`, raise the ceiling in the JSON with a `sampling_ceiling_reason`, or list the config in `sampling_exempt` as `"<config>": {"rate": <n>, "reason": "..."}`. An exemption is never inferred.

## R2 lifecycle backstops

`r2_lifecycle` writes lifecycle rules to `releases` (and `staging` when the listing shows it). The application decides first (`housekeeping/cleanup_versions.py` Phase 8 deletes `<fmt>/dryrun-*` past 7 days and `<fmt>/pr-N` past 3 days); the rules catch only what it missed:

- `spend-guard-pr-<fmt>` expires `<fmt>/pr-` at 14 days;
- `spend-guard-dryrun-<fmt>` expires `<fmt>/dryrun-` at 21 days;
- `spend-guard-multipart` aborts incomplete multipart uploads after 1 day (platform default is 7).

`<fmt>` is each of `cli npm apt rpm apk archlinux`, which makes 13 rules.

```bash
PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile rotation -- \
    env PYTHONPATH=.ci python3 -m rediacc_ci.ops.r2_lifecycle --check   # exit 1 on a missing, drifted or planted rule
PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile rotation -- \
    env PYTHONPATH=.ci python3 -m rediacc_ci.ops.r2_lifecycle list
PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile rotation -- \
    env PYTHONPATH=.ci python3 -m rediacc_ci.ops.r2_lifecycle apply     # idempotent
```

Auth is `cf_auth.resolve`: a ready `CF_MANAGEMENT_TOKEN`, or the Global API Key pair (bws profile `rotation`), which mints a token with Workers R2 Storage Write and destroys it afterwards. To change a window, edit `PR_EXPIRE_DAYS`, `DRYRUN_EXPIRE_DAYS` or `MULTIPART_ABORT_DAYS` in the module and run `apply`.

**Backup-bucket exclusion.** A bucket matching `PROTECTED_PATTERNS` (`*backups*`, `*configs*`: any name holding `backups` or `configs`, so `backups-<region>` and `configs-<region>` are covered) is refused before any call, and only `ALLOWED_BUCKETS` are ever written. The account Worker's chunk GC is authoritative for backups, and a lifecycle expiry would delete a chunk the index still references. `list` and `--check` read the protected buckets and report any rule beyond the platform default as `PLANTED`.

## Weekly usage report

`.github/workflows/ops-cf-usage-report.yml` runs `cf_usage_report` Mondays 06:23 UTC and on `workflow_dispatch`, appending the output to the step summary. It is read-only (GraphQL Analytics reads and one log count). Run locally under the `cf-usage-report` bws profile:

```bash
PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile cf-usage-report -- \
    env PYTHONPATH=.ci python3 -m rediacc_ci.ops.cf_usage_report
gh workflow run ops-cf-usage-report.yml
```

Each line is `OK` or `OVER` with the value and its ceiling. Ceilings come only from the `report` object of the JSON, and a missing key is an error: `workers_requests_month`, `workers_cpu_ms_month`, `r2_storage_bytes`, `r2_class_a_month`, `r2_class_b_month`, `d1_storage_bytes`. Each is compared with the account total.

**Container alarm.** Cloudflare offers no usage alert for Containers, so this is the alarm. Each Containers application (one proxy target) is compared with `containers_memory_gib_seconds_month` (20,000,000) and `containers_vcpu_seconds_month` (2,500,000), each about 50 USD a month at 0.0000025 USD per GiB-second and 0.00002 USD per vCPU-second, so one target at both ceilings would estimate about 100 USD. `containers_target_usd_month` (50) therefore bounds each application's estimated memory plus vCPU cost in dollars, which is what the ruling sets; the per-metric ceilings remain as well. `containers_total_usd_month` (350) bounds the estimated sum over 7 targets. The estimate leaves out the monthly included amounts, so it is an upper bound. Operator ruling `ASKED:2026-10-26T16:35Z`, "Raise to ~$50/target". A bench proxy application (named `<bench proxyWorkerName>-orgexecutor` in regions.json, found through `GET /accounts/<id>/containers/applications`, a failed read being exit 2) is held to `containers_bench_target_usd_month` (10) instead of `containers_target_usd_month`, a fifth of a production target, so a stuck rehearsal executor is an `OVER` line ending in `bench proxy`. An application over any of its per-target ceilings is an `OVER` line naming the estimated cost.

The report also counts the account Worker's `Nightly maintenance is NOT running` line over seven days in Loki (`OBS_GRAFANA_READ_TOKEN`), falling back to the Workers Observability telemetry query, and prints `ALERT maintenance ...` when it was logged.

Exit 0 when nothing is over, 1 on any `OVER` or `ALERT`, 2 when a read came back empty or failed, because a guard that cannot look has not passed. To raise a ceiling, run `npm run settings -- set cf.<id> <value> --reason '<why>'`; the ids are the `report` keys above.

## Sampling gate

`check:ci-worker-observability-budget` (lane `quality-static`) reads every `workers/*/wrangler*.toml`, excluding `wrangler.template.toml` and `wrangler.dev.toml`:

- each enabled `logs` or `traces` signal needs an explicit numeric `head_sampling_rate` in (0, 1], at or under `worker_observability.sampling_ceiling` (1 today), or under the rate in `sampling_exempt` for a config named there;
- a config matching a `persist_disallowed` glob never sets `persist = true`, and a signal that does not persist names at least one destination;
- a signal or table with `enabled = false` is not judged.

```bash
npm run check:ci-worker-observability-budget
python3 .ci/scripts/quality/check_worker_observability_budget.py --selftest
```

Exit 1 on findings, 2 when a control fails or no verdict is possible (zero configs parsed, an unreadable config, a missing `worker_observability` object).

## Leftovers report

Every test, drill, lab and preview Cloudflare resource has a row in `.ci/config/cloud-inventory.json` (owner, purpose, TTL, class), written only through the `.ci/rediacc_ci/housekeeping/cf_inventory.py` verbs (`register`, `expire`, `forget`, `create`), never by hand. `cf_inventory.create` registers a resource before the wrangler or API create runs, so a crash between the two leaves a row the reaper can expire. Design: `agent/plans/PLAN-cloud-inventory.md`.

`cf_leftovers` lists, with GET only, what neither a deploy target nor a registry row carries: Workers scripts (PR previews `pr-<n>` excluded), D1 databases matching `edge-*` or `*-bench`, R2 buckets, queues, containers, Durable Object namespaces, Pages projects, Workers routes whose script is absent, and custom domains whose service is absent. The reverse direction is judged too: an object a target owns that the account lacks is reported as `declared, not deployed`. The report deletes nothing, a finding is a report line and exits 0, and only an unreadable listing or an incomplete environment exits 1. The `cf-leftovers` job of `.github/workflows/ops-housekeeping.yml` runs it daily at 03:00 UTC.

```bash
PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile cf-usage-report -- \
    env PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_leftovers
```

The gate is `npm run check:ci-cf-inventory` (`cf_leftovers --check`, step "Cloudflare inventory" of `.github/workflows/ci-quality.yml`; the step "Cloudflare inventory (read-only)" of the same workflow runs `cf_leftovers --check --read-only` on pull requests, which refuses every non-GET request). It is red on a finding the shrink-only baseline `.ci/policy/cf-leftovers-baseline.json` does not hold, and on a registry row of a reapable class past its TTL. An unreadable listing or credentials the store refuses exit 2, and a machine with no bws store exits 77 (blocked), never green.

The reaper deletes registered, expired rows of class `test`, `drill`, `lab` or `preview`, and nothing else:

```bash
PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile deploy-workers -- \
    env PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory reap [--write] [--only NAME ...]
```

A dry run is the default and lists what `--write` would delete, through the delete path of `cf_retire`. It refuses a name a deploy config carries, a company-shaped name on a row that is neither `test` nor `lab`, and an object another Worker still binds, and it forgets a row only after a fresh listing no longer holds the object. Nothing schedules it: it runs from a session, and the PR preview families are reaped by `cleanup_versions.py` instead.

The guard `block_cf_create_outside_inventory` (with its `_shell` twin for shell writes) refuses code that adds a `wrangler d1 create`, `r2 bucket create`, `queues create`, a Cloudflare create API call or a new Worker `name =` outside `cf_inventory.py` and the production deploy files, and names the helper. A leftover is reaped or registered through these paths, not deleted by hand.

## Deploy inventory

`.ci/config/cloud-inventory.json` also holds `targets` (one row per deploy target) and `matrix` (the capabilities each target kind requires). It is written only through `cf_inventory target add`, `target set` and `matrix set`. A row records where its names come from and never copies one, and `cf_inventory.targets()` resolves the owned resources at read time. Design and rulings: `agent/plans/PLAN-cloud-inventory.md`.

The target kinds are `shared-region`, `bench`, `enterprise-company`, `ring-canary`, `preview`, `test-resource`, `global-service`, `dev` and `cron` (`TARGET_KINDS` in `cf_inventory.py`). The capabilities are `owner`, `probe`, `release-smoke`, `preview-stage`, `boot-test`, `alert`, `config-parity`, `ttl`, `teardown`, `purpose` and `stale-alarm`, and the `matrix` section lists the kinds that require each one, with the file that must read its declaration.

The gate is `npm run check:ci-deploy-inventory` (`.ci/rediacc_ci/quality/deploy_inventory.py`). Rule M1 flags a required cell a row lacks, M2 a capability whose consumer does not read the inventory, M3 a reference that resolves to nothing (a wrangler config or cron with no row), and M4 a literal tuple of the regions.json ids outside `.ci/rediacc_ci/core/regions.py`. The company half reads the control databases and needs credentials. `check:ci-deploy-inventory-static` is the half that needs neither, and it is the step "Deploy inventory (static half)" of `.github/workflows/ci-quality.yml`. Zero rows, zero regions or zero capabilities is CANNOT RUN, exit 1, never green; a company listing that cannot be read is UNCHECKED, exit 2.

`.ci/policy/deploy-inventory-baseline.json` holds today's gaps and only shrinks: a new missing cell is red, and a baselined cell that turns green is red until `deploy_inventory --write-baseline` drains it. That write never adds an id once the file exists.

Two guards refuse a new target that has no row. `block_deploy_target_without_row` (chain `pre-edit`) refuses a new non-template wrangler config, a new `crons` string or a new workflow `schedule:` entry with no row for it. `block_deploy_target_without_row_shell` (chain `pre-bash`) refuses the same writes made through the shell, and `enterprise add` while the `enterprise-company` family row is missing or undeclared. Both name the `cf_inventory` verb that adds the row.

The Stop hook prints the missing cells through `.claude/hooks/stop/wl_deployinv.py`, which reads the gate's cache `.ci/cache/deploy-inventory/last.json` and the static half and never the network. The effort key `deploy-inventory` in `.claude/config/effort.json` blocks at `on` on a missing cell the baseline does not hold.
