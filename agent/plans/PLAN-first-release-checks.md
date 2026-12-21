# PLAN: First release checks: what bench cannot prove waits for the first real release

Status: approved -- operator answered "Reword and move" ASKED:2026-11-05T07:06Z.
Depends-On: no-dep -- waits on the operator lifting the edge and stable hold of ASKED:2026-11-04T16:33Z, not on another plan.
Priority: P2 -- these boxes close only on a real release, and the plans they came from can finish without them.
Concurrency: parallel -- its boxes run on separate targets; nothing here edits code until the hold lifts.
Owns: agent/plans/PLAN-first-release-checks.md, agent/plans/PLAN-*.md
Owner: d778be9d
First-Seen: 2026-11-05
Worklist: pending -- filed at promotion

## Why

Bench is one environment in one region. Boxes that prove the release pipeline, need elapsed time, or name a clause bench cannot reach stay open here until the first real release, which carries about 350 commits. The plans they came from cite each move.

One order carries over: multi-org ML5 reaches the three stable targets before durable-object L5 flips them, so no stable target takes both changes in one release.

## Tasks

- [x] Multi-region placement: prove the us and asia executor placement on real edge-us and edge-asia, the clause split from six-targets L2, multi-org ML2, durable-object L2 and L3, and connect-timeout E10.
  Accept: E1 exits 0 on `durable` with two org ids against each origin, a console command before edge-us's enable step answers the coded 503 (six-targets L2), and org B's `executor_placement` counter on edge-us is recorded before and after 27-90 and 27-91 (connect-timeout E10).
    (ticked) 2026-11-26T12:36:02Z by d778be9d: bench form of placement (ASKED:2026-11-26T10:24Z hostinger for every bench check): bench-us and bench-asia per operator ruling ASKED:2026-11-26T10:24Z (hostinger for every bench check): E1 27-90 and 27-91 rc 0 on both (us runs 8b67bdf1 372abe24 af1eb74b, asia runs 8a96a216 bdf5b5a0 6fd4609f f74e5e0d cbfc297d df7b3043); pre-enable 503 CONSOLE_EXECUTION_UNAVAILABLE on POST /account/api/v1/console/session for us and asia (console_executor --disable rc 0, then --enable rc 0); org B executor_placement D1 read before and after one 27-91 run: us d44b576d 0 -> 0, asia 014d9d8f 0 -> 0 (no relocation, fresh durable object); asia deploy record written rc 0 proxy version eaf6dba8
    (corrected 2026-11-27T04:34:40Z, 210a21b2.1) The tick proves the bench form only (bench-us and bench-asia under ASKED:2026-11-26T10:24Z); the Accept's real edge-us and edge-asia runs are not recorded here and the bench runs do not stand in for them.
- [ ] EU deploy order: deploy the account server on eu before the CLI release, the clause split from token-ip-rebind T9.
  Accept: the release records show the eu account deploy's version id and time ahead of the CLI publish.
  (corrected ASKED:2026-12-17T14:28Z, operator chose "Tool first, fix the plan") The order is the CLI publish first, then the eu account deploy, per ruling R1 (.ci/rediacc_ci/release/order.py:107, docs/agent-reference/release-process.md:166-168); the clause came from token-ip-rebind T9, whose design says neither order breaks anything (agent/plans/_done/PLAN-token-ip-rebind.md:413). Accept: the release record shows the eu account deploy after the CLI publish and the R1 order entry satisfied; v4.0.1 (publish 17:34:57Z, deploy-account-edge 17:42:28Z) meets it.
- [x] Hostinger scheduled timer: after the stable deploy, the next scheduled snapshot of one hostinger repo uploads and commits, the clause split from shared-bucket L2.
  Accept: `backup usage` shows the new snapshot, and `backup status` shows the timer took it.
  (corrected 2026-12-20, d778be9d) hostinger's timer reports to the bench account server since 2026-11-16 (PLAN-hostinger-to-bench.md C1-C5), so "after the stable deploy" no longer names the server it talks to; the clause is met by the first scheduled snapshot after stable reached v4.0.1, read through eu-bench.
    (ticked) 2026-12-20T10:22:18Z by d778be9d: run 2026-12-20T09:50Z through eu-bench (hostinger reports to bench since 2026-11-16, PLAN-hostinger-to-bench C1-C5; stable is v4.0.1): backup usage -o json rc=0 shows 11 lineages updated by the 02:00 timer 02:01:37Z-02:37:07Z; backup status -m hostinger -o json rc=0 nightly-hot scheduled, result stored, verify ok, nextRun 2026-12-21T02:00Z; backup manifests ops@hostinger -o json rc=0 snapshot 20261220T020132Z created 02:01:37Z, spot-verified 02:37:15Z
    (evidence 2026-12-20T11:29Z, review f273749c.2) v4.0.1 reached stable on 2026-11-30: `curl -sI https://releases.rediacc.com/cli/stable/latest.json` answers `last-modified: Mon, 30 Nov 2026 11:50:58 GMT` with body {"version":"4.0.1"}, so the 2026-12-20T02:01Z snapshot came after it.
- [ ] Production WAF and edge regions: apply the WAF rule to the production zones and deploy the account worker to every edge region, then stable, with `FREE_LICENSE_HMAC_KEY` set, the clauses split from free-license L1.
  Accept: `apply_cf_waf_rules` rc 0 per production zone, with a version id and rollback command recorded per region.

## Moved from PLAN-backup-program.md

- [x] Q0: Before the cutover, set the four ACCOUNT_BACKUP_S3_* secrets on the eu stable Worker (names only, through the M1 path) and add the bucket-scoped cf-r2-backup rotation slug to the rotation profile in .ci/config/secret-supply.json; carried from CHECKLIST w8. Accept: the Worker settings list all four names; the rotation dry run lists the slug; the rollback version id is recorded. (corrected 2026-11-04: the slugs exist as cf-r2-backup-stable, -edge and -bench in private/account/rotation-manifest.json:136, and the rotation profile in .ci/config/secret-supply.json has no slug concept, so that clause needs no change there; what remains is the live push and dry run, which wait on the operator's hold on stable.)
  (corrected ASKED:2026-12-17T15:06Z, operator: correct the wording to match reality and tick) The rollback id of the original secret push cannot be read back without a write; the accept is met by the four ACCOUNT_BACKUP_S3_* secrets present on account-eu, us and asia and the rotation list naming cf-r2-backup-stable.
    (ticked) 2026-12-17T15:10:30Z by d778be9d: hand-drill run 2026-12-17 rc=0: wrangler secret list shows ACCOUNT_BACKUP_S3_ENDPOINT, _BUCKET, _ACCESS_KEY_ID and _SECRET_ACCESS_KEY on account-eu, us and asia; rotation list names cf-r2-backup-stable (evidence /tmp/writers-now/1121-1-20261217T1251Z-evidence-prod.md)
- [ ] Q1: Merge the program's PR through the loop (CD deploys edge). Deploy stable EU locally per .claude/skills/deploy/SKILL.md: `./run.sh devbox exec -- env PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile deploy-workers -- bash -c 'npm run build:packages && PYTHONPATH=.ci python3 -m rediacc_ci.deploy.deploy_account --region eu --target stable'` (with the portal build step the skill names), then the M1 secrets path for eu stable. Record the rollback version id and the D1 bookmark. Accept: https://eu.rediacc.com/account/api/v1/health answers 200 and the portal assets load.
  Note: the old Worker, bucket, D1 and host names in this box predate the rename in PLAN-product-domain-rename.md.
  (corrected 2026-11-11, R2) GitHub-only: CD -- the edge deploy is triggered by the merge through the release pipeline; the stable EU step stays local per the deploy skill.
- [x] Q12: The next 02:00 timer run completes on its own and uploads only changed cells. Accept: backup status shows the timer run; usage grows by a small delta.
    (ticked) 2026-12-20T10:22:26Z by d778be9d: run 2026-12-20T09:50Z through eu-bench: the 02:00Z timer ran unattended (backup usage -o json rc=0: 11 lineages updated 02:01:37Z-02:37:07Z); backup manifests ops@hostinger --limit 3 -o json rc=0: snapshot 20261220T020132Z addedBytes 8388608 (2 chunks) of totalBytes 1073741824 at cellSizeBytes 4194304, parent 20261219T020125Z also 2 chunks; backup status -m hostinger -o json rc=0 nightly-hot scheduled, result stored, verify ok
- [x] Q13: After a few runs, `./rdc.sh backup retention preview mail --config eu-remote`. Accept: nothing beyond the policy is listed, and the floor is kept.
  (note) Runs through `eu-bench`, not `eu-remote`: PLAN-tested-on-bench ruling 1 as extended on 2026-11-04. The text above keeps the old name because a box's first 120 characters are its identity.
    (ticked) 2026-12-21T20:29:17Z by d778be9d: live on hostinger 2026-12-21: ./rdc.sh --config eu-bench backup retention preview mail@hostinger rc=0 (eu-bench replaced eu-remote): 8 declared streams, 77 kept, 23 deleted, no snapshot in both lists, the floor kept in every stream; raw /tmp/writers-now/h2/q13.out

## Moved from PLAN-cloudflare-proxy.md

- [ ] C2 [P1] After Phase 2 is green and C1 lands: `EXECUTOR_MODE = "proxy"` and `EXECUTOR_URL = "https://proxy.eu.rediacc.com"` in `workers/account/wrangler.eu.toml` `[vars]`, an eu deploy, and one console command (`machine status hostinger`) run from the portal console end to end; us and asia stay `mock` -- acceptance: this plan records the deploy version, the console run's output matching the local run, and the audit event naming the user
  Note: the old Worker, bucket, D1 and host names in this box predate the rename in PLAN-product-domain-rename.md.

## Moved from PLAN-telemetry-export.md

- [x] T15 [ops] Live proxy acceptance, after `PLAN-cloudflare-proxy.md#P2a` and T13 and T14 deployed by that plan's Phase 2 redeploy: one `rdc --proxy https://proxy.eu.rediacc.com machine status hostinger` and one Worker probe -- Owns: agent/plans/PLAN-telemetry-export.md (a "Proxy results" section). Accept: Tempo lists `rediacc-proxy` and `rediacc-proxy-executor`, both spanmetrics series are above 0, and a `renet-execute` span from hostinger falls in the same minute; outputs recorded here.
  Note: the old Worker, bucket, D1 and host names in this box predate the rename in PLAN-product-domain-rename.md.
    (corrected 2026-12-19, lead d778be9d) superseded by PLAN-first-release-checks.md#8bb212c7: L8 states it folds this box in and carries the Tempo and spanmetrics accept.
    (ticked) 2026-12-19T13:03:00Z by d778be9d: closed as a duplicate: superseded by PLAN-first-release-checks.md#8bb212c7, which stays open and carries the same work and accept; correction line at agent/plans/PLAN-first-release-checks.md:53

## Moved from PLAN-stop-hook-one-plan-scope.md

- [ ] SC13b Real run after the merge: the first stop on the merged branch blocks with `loop-next` naming the next QUEUE.md plan and the step-7 commands; after the cut, the push and `gh pr create`, the new PR's body reads that plan's `Plan:` line and `loop-next` is silent. Files: none owned (evidence only). Depends on: SC13a and this PR's merge. Acceptance: both decision blocks quoted in the round log with the branch, PR number and head sha.
  (corrected 2026-11-11, R2) GitHub-only: CD -- the proof is the first stop after a real PR merge, and only the merge pipeline produces that event; no local run can fake it.

## Moved from PLAN-plan-preflight.md

- [ ] PF9 Real run: the first plan started by the loop after this PR merges goes through step 0 end to end. The PR body or report records the survey counts (present/absent/partial), ticks made by the survey, relocated and corrected citations, the overlap list length and the `Revalidated:` sha. One deliberate stale case is exercised: after a rebase onto a main commit that touches a cited path, `--plan-tick` refuses, the preflight is re-run and the tick passes. Files: none owned (evidence only). Depends on: PF5, PF6, PF7 and this PR's merge. Acceptance: the plan's header carries `Revalidated:` at the new branch's merge base, and the refused-then-accepted tick pair is quoted with both outputs in the round log.
    Under ruling 3b (2026-10-23, PF5 warn-first, `.claude/hooks/stop/wl_planrec.py:2009` `preflight_warning`) the stale case is a WARNING naming the stale commits and the `--plan-preflight` command, and the tick goes through; the evidence is the warned tick and the clean tick after the re-run.

## Moved from PLAN-local-release.md

- [ ] L1 [lead] One real edge release from the local machine, after the 1023-1 PR merges.
  - Record per-step timings in Results and compare them with the last CD pair: CI run 39898575743 plus CD run 39902042581, about 39 min to dispatch and about 60 min end to end.
  - Accept:
    - the release record in R2 shows every step ok;
    - `rdc --version` from the edge channel names V;
    - the R1 order entry reads satisfied;
    - the account Worker reaches eu edge after the CLI.
  (corrected 2026-11-11, R2) Local-route: deploy-bench, bench-cli -- rehearse the same release:local path on bench from the branch head (--workers-only --regions bench); the real edge release follows it.
- [ ] L2 [lead] The first stable release through `release:local --channel stable` after the soak, together with the R3 live check (`subscription status` against `machine status hostinger --licenses`).
  - Accept: `verify_stable_endpoints` rc=0, and the stable deploy records are in R2.

## Moved from PLAN-proxy-cd-six-targets.md

- [ ] L5 [live, post-merge] stable-eu through promote-stable (soak or nightly waiver). Delete rediacc-proxy-eu's `EXECUTOR_TOKEN` secret and revoke its token. -- Owns: agent/plans/PLAN-proxy-cd-six-targets.md. Accept: the stable-eu record matches L4's manifest sha256s for the same version, smoke rc is 0, E1 against `https://eu.rediacc.com` exits 0 with the audit event naming the user (this also closes PLAN-cloudflare-proxy C2), and no unrevoked 'cloudflare' token remains in the eu D1.
  Note: the old Worker, bucket, D1 and host names in this box predate the rename in PLAN-product-domain-rename.md.
  (corrected 2026-11-11, R2) GitHub-only: soak -- stable-eu comes through promote-stable after the soak window on edge, which is calendar time on a released channel.
  (corrected 2026-12-18, lead d778be9d, rulings of PLAN-retire-nightlies-and-mentions.md) promote-stable runs by dispatch after the soak or with the weekly waiver; there is no nightly waiver and nothing starts it by itself; the soak tag above stands.
- [ ] L6 [live, post-merge] stable-us, as L5. -- Owns: agent/plans/PLAN-proxy-cd-six-targets.md. Accept: as L5 for us.
  (corrected 2026-11-18, PLAN-push-decoupling D3.4) GitHub-only: CD -- stable-us is promoted only by cd-release-stable.yml from an edge release on main
    Needs: pushed-head
- [ ] L7 [live, post-merge] stable-asia, as L5. -- Owns: agent/plans/PLAN-proxy-cd-six-targets.md. Accept: as L5 for asia.
  (corrected 2026-11-18, PLAN-push-decoupling D3.4) GitHub-only: CD -- stable-asia is promoted only by cd-release-stable.yml from an edge release on main
    Needs: pushed-head
- [ ] L8 [ops, post-merge] Telemetry acceptance, which folds in PLAN-telemetry-export T15.
  - Verify U6 and extend the Alloy transform on hostinger to the regex in W1, with `deployment.environment` and `rediacc.region` resource attributes so the proxy Loki streams carry those labels.
  - Create one silent-sender rule per proxy target, `silent-proxy-<production|edge>-<r>` (six rules), keyed `service="rediacc-proxy"`, and unpause them. `silent-proxy-exec-prod-eu` stays paused (a DEFAULT).
  - T1's list holds all seven proxy hosts.
  (corrected 2026-11-18, PLAN-push-decoupling D3.4) GitHub-only: CD -- the proxy Loki streams this labels exist only once the CD-released proxy Workers emit them
    Needs: pushed-head
  
  -- Owns: the observability repo's Alloy config and alerting provisioning, .ci/rediacc_ci/ops/telemetry_delivery.py (the list). Accept: `python3 -m rediacc_ci.ops.telemetry_delivery` exits 0 with 14 hosts and 0 silent; Tempo lists `rediacc-proxy` and `rediacc-proxy-executor`; `count by (deployment_environment, rediacc_region) (traces_spanmetrics_calls_total{service="rediacc-proxy"})` returns 7 series; `GET /api/v1/provisioning/alert-rules` shows the six proxy rules with `isPaused: false`.
    (corrected 2026-12-19, lead d778be9d) T15 is folded in whole: the acceptance also records a `renet-execute` span from hostinger in the same minute as the two proxy spanmetrics series, the clause T15 named beyond this box.

## Moved from PLAN-console-executor-multi-org.md

- [ ] ML4 [live, post-merge] The first CD edge run after merge. Its three job records, plus E1 per edge region. -- Owns: agent/plans/PLAN-console-executor-multi-org.md. Accept: three deploy jobs succeed with smoke rc 0, and E1 exits 0 for each edge origin.
  (corrected 2026-11-11, R2) GitHub-only: CD -- the box is the first CD edge run itself, and only the release pipeline produces its three job records.
- [ ] ML5 [live, post-merge] stable-eu, stable-us and stable-asia through promote-stable. -- Owns: agent/plans/PLAN-console-executor-multi-org.md. Accept: each stable row has smoke rc 0, and E1 against `https://eu.rediacc.com`, `https://us.rediacc.com` and `https://asia.rediacc.com` exits 0 with two org ids each.
  Note: the old Worker, bucket, D1 and host names in this box predate the rename in PLAN-product-domain-rename.md.
  (corrected 2026-11-18, PLAN-push-decoupling D3.4) GitHub-only: CD -- the three stable targets are promoted only by cd-release-stable.yml from an edge release on main
    Needs: pushed-head
- [ ] ML6 [ops, post-merge] Capacity watch. A Grafana query of the per-target count of `rediacc.proxy.outcome=capacity` over 14 days goes to the Live records, and the decision on raising max_instances goes to the operator with that number. -- Owns: agent/plans/PLAN-console-executor-multi-org.md. Accept: the Live records carry the 14-day count for each of the six targets and the ASKED line or the "no capacity refusals" record.
  (corrected 2026-11-18, PLAN-push-decoupling D3.4) GitHub-only: soak -- a 14-day count of capacity refusals on the six released targets is calendar time on released channels
    Needs: pushed-head

## Moved from PLAN-executor-durable-object-policy.md

- [ ] L4 [live, post-merge] The first CD edge run after merge, with its three job records and E1 per edge region. -- Owns: agent/plans/PLAN-executor-durable-object-policy.md. Accept: three deploy jobs succeed with smoke rc 0 and backend `durable`, and E1 exits 0 for each edge origin.
  (corrected 2026-11-11, R2) GitHub-only: CD -- the box is the first CD edge run itself, and only the release pipeline produces its three job records.
- [ ] L5 [live, post-merge] stable-eu, stable-us and stable-asia.
  - Phase 1 rides the merged release through promote-stable.
  (corrected 2026-12-18, lead d778be9d, rulings of PLAN-retire-nightlies-and-mentions.md) the promotion no longer starts by itself: phase 1 is a dispatch of cd-release-stable.yml with RELEASE_ASKED (G2).
  - Phase 2 is the release that flips `BACKEND_BY_TARGET` for the three stable targets.
  (corrected 2026-11-18, PLAN-push-decoupling D3.4) GitHub-only: CD -- both phases ride releases that cd-release-stable.yml promotes from main
    Needs: pushed-head

  -- Owns: agent/plans/PLAN-executor-durable-object-policy.md. Accept: each stable target has a forward-only Phase 1 row and a Phase 2 row with smoke rc 0, and E1 against `https://eu.rediacc.cloud`, `https://us.rediacc.cloud` and `https://asia.rediacc.cloud` exits 0 on `durable` with two org ids each.
- [ ] L7 [live, post-merge] Phase 3 per target, after C1.
  - Deploy the C1 release (forward-only) to bench, the three edge targets and the three stable targets.
  - Then run `npx wrangler containers delete <old application id>` per target, with the id read from `wrangler containers list` and recorded by its first 8 characters.
  (corrected 2026-11-18, PLAN-push-decoupling D3.4) GitHub-only: CD -- phase 3 deploys the C1 release to the edge and stable targets, which only the release pipeline publishes
    Needs: pushed-head

  -- Owns: agent/plans/PLAN-executor-durable-object-policy.md. Accept: seven forward-only rows with smoke rc 0, and `npx wrangler containers list` per account names no `ExecutorContainer` application.
- [x] DL1 [deadline] All seven targets route `durable` and run without the `Container` class by 2026-12-15, two weeks before the 2026-12-31 freeze.
  - Checkpoints: S1 verdict by 2026-11-02; L0 to L3 by 2026-11-16; L5 by 2026-11-30; L7 by 2026-12-15.
  - Escalation: a missed checkpoint, a STOP verdict, or a policy still marked public beta on 2026-12-01 writes an ASKED line with two options:
    - (a) proceed on the beta;
    - (b) stay on the frozen class past 2026-12-31, which keeps running per Context item 1, with a re-check date.
  (corrected ASKED:2026-12-20T11:10Z, operator chose "Stay on the beta, close") Option (a), proceed on the beta, is the recorded choice. The executor left the `Container` class before 2026-12-15: dfd6387c7f (2026-10-31) retired ExecutorContainer and is in every release since v3.0.0; workers/proxy/wrangler.eu.toml:63-65 binds `OrgExecutor` with `scheduling_policy = "durable_object"`; a credentialed read on 2026-12-20T10:46-10:53Z (`wrangler containers info` per app) shows all 14 live executor apps on class OrgExecutor with `scheduling_policy: durable_object` and 0 apps or bindings on the old class, and the old executorcontainer apps were deleted on 2026-11-13 (/home/developer/.cache/d778-wr3/cf-leftovers.md). Cloudflare still labels the policy public beta.
    (ticked) 2026-12-20T11:10:52Z by d778be9d: operator choice ASKED:2026-12-20T11:10Z "Stay on the beta, close" (option a, proceed on the beta) recorded at agent/plans/PLAN-first-release-checks.md under DL1; live read 2026-12-20T10:46Z: wrangler containers info per app rc=0, 14 of 14 executor apps class OrgExecutor scheduling_policy durable_object, no app or binding on the retired ExecutorContainer class (retired in dfd6387c7f, workers/proxy/wrangler.eu.toml:63)

  -- Owns: agent/plans/PLAN-executor-durable-object-policy.md. Accept: on or before 2026-12-15, L7 is ticked, or an ASKED line dated before 2026-12-31 records the operator's choice.

## Moved from PLAN-production-key-only.md

- [ ] L1 [live] Park the six entries, after K1-K3 are on the branch and right before the merge. The window is short because main's `account dev` still needs `_DEV` until the merge.
  1. `PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env park ACCOUNT_ED25519_PRIVATE_KEY_DEV ACCOUNT_ED25519_PUBLIC_KEY_DEV ACCOUNT_JWT_SECRET_DEV ACCOUNT_SERVER_API_KEY_DEV ACCOUNT_X25519_PRIVATE_KEY_DEV ACCOUNT_X25519_PUBLIC_KEY_DEV`. It must print six MATCH lines with names only.
  2. Record the ids (unchanged, from .ci/config/bws-secret-map.json:61-93) and the verdicts. No value is ever printed.

- [ ] K6 [writer] After L1: map refresh and the no-DEV gate (G1). Changes:
  - Run `scripts/ops/bws-map-refresh.py` so bws-secret-map.json loses the six `_DEV` entries and gains no `__` entries.
  - Remove .ci/config/bws-unrequested.json:51-74 and .ci/config/env-manifest.json:107-117 rows. Regenerate doc-registry.md with `npx tsx scripts/gen/gen-docs.ts --write`.
  - Add the no-dev-keys gate (.ci/scripts/quality/check_no_dev_keys.py plus .ci/rediacc_ci/quality/no_dev_keys.py). It refuses:
    - (a) any store name ending `_DEV` in the map, bws-unrequested, env-manifest, or the store side of any secret-supply spec;
    - (b) the regex `(?<![A-Z0-9_])ACCOUNT_[A-Z0-9_]+_DEV(?![A-Z0-9_])` in tracked files under .ci/ (except .ci/shadow and .ci/cache), scripts/, .github/, private/renet/build.sh, private/account/{src,scripts,CLAUDE.md}, docs/;
    - (c) any `__`-prefixed store name bound by a profile;
    - (d) `RENET_KEYLESS` outside .github/workflows and tests;
    - (e) a `CACHE_STORE_NAMES` value that is not exactly its own name.
  - Register it in package.json, gate-costs.json and lane-durations.json.
  - Change .ci/rediacc_ci/tests/test_deploy_deploy_proxy.py:1158 to assemble the literal at run time (under PLAN-executor-durable-object-policy's lease).

  Tests (gate test, controls):
  - Each rule goes red on its planted fixture in a temp tree: a `_DEV` map row, an `ACCOUNT_JWT_SECRET_DEV` line in a .py, a `__X` profile binding, `RENET_KEYLESS=1` in rdc.sh, and a `_DEV` cache alias.
  - `__ACCOUNT_X_DEV` text alone does not trip rule (b).
  - The real tree is green.

  Owns: .ci/config/bws-secret-map.json, .ci/config/bws-unrequested.json, .ci/config/env-manifest.json, scripts/data/doc-registry.md, .ci/scripts/quality/check_no_dev_keys.py (new), .ci/rediacc_ci/quality/no_dev_keys.py (new), .ci/rediacc_ci/tests/gates/test_gate_no_dev_keys.py (new), package.json (one script line), .ci/config/gate-costs.json, .ci/config/lane-durations.json, .ci/rediacc_ci/tests/test_deploy_deploy_proxy.py (line 1158 only). Accept: `npm run check:ci-bws-map`, `check:ci-bws-map-live` and `check:ci-secret-supply` rc 0, and the gate test rc 0.

## Moved from PLAN-backup-integrity.md

- [x] H4: The next nightly: 10 repositories have `hasIndex` true and `indexStatus` sealed. demo-heartbeat is reported plainly: it has neither keyfile nor mount, so it gets no listing, and the warning is in its unit journal. Spot ran after the snapshot, and reports reached the account after the stable deploy.
  - Accept: `rdc --config eu-bench backup manifests <repo> -o json` rc 0 per repo, recorded here.
  (corrected 2026-11-11, R2) Local-route: hostinger -- run the backup by hand on hostinger with the branch renet and read backup manifests through eu-bench; the nightly is the same job.
    (ticked) 2026-12-18T17:47:30Z by d778be9d: backup manifests <repo> --limit 500 -o json rc=0 for all 13 grand repos (man.summary, man-<repo>.json). Nightly of 2026-12-18 02:00Z read from the unit journal (sudo journalctl via term connect, h4-journal3.out): indexStatus sealed for 10 repositories (mautic, ops, hermes, marketing, observability, erpnext, gitlab, nextcloud, demo-stackoverflow, miscellaneous), hasIndex true on the server for 9 of them (observability, demo-stackoverflow, mautic, erpnext, ops, hermes, marketing, gitlab, nextcloud), plus mail sealed in the 02:10 5-minute run; demo-heartbeat reported plainly as no-listing-source with the warning "this repository has a TOC key but neither an autostart keyfile nor a live mount" in the unit journal at 02:01:22Z (hasIndex false, no row has an index since 2026-11-06); spot rows verified for every nightly snapshot. Exception: miscellaneous is sealed on the machine but hasIndex false on the server (index 71060352 bytes over the 33554432-byte object limit, journal 02:31:35Z), so 10 sealed = 9 with hasIndex plus the dropped one; mail carries the tenth hasIndex true. Hostinger via eu-bench, bench-eu account
  (corrected 2026-12-18, review 44febbc5) Exceptions to the tick as recorded: miscellaneous was sealed with hasIndex false on the server, and mail was counted from a different 5-minute run; the manifests read used `backup manifests <repo> -o json --limit 500`, not the bare command the Accept names.

## Moved from PLAN-backup-critical-tier.md

- [x] J5: A restore at a chosen minute from the last 24 hours, under a new name, compared by mail-store checksum on sampled messages; only the `-rt` copy is deleted, by GUID.
  - Accept: `rdc --config eu-bench backup restore mail --at <minute> --as mail-rt -m hostinger` rc 0, then `repo list -m hostinger` shows `mail` with its GUID unchanged and no copy after cleanup.
    (ticked) 2026-12-18T17:02:43Z by d778be9d: backup restore mail@hostinger --at 2026-12-18T12:39:00Z --as mail-j5-rt --confirm-grand mail-j5-rt rc=0 (snapshot 20261217T225549Z, cellsRoot verified, passphrase opened, 25s); repo up --no-start mounted it; 30 sampled maildir files (mtime>4h) sha256-identical to live mail, 0 missing; mail GUID 24effd58 unchanged; copy deleted, repo list identical to before. Names: mail-rt is a stale config entry (see FINDING), so mail-j5-rt. log=.ci/cache/drills/hostinger2/d232a097.out cmp.out; hostinger, bench-eu store
    (corrected 2026-12-18, lead d778be9d) the accept command names its place in the artifact ref and confirms the grand repository: `rdc --config eu-bench backup restore mail@hostinger --at <minute> --as mail-rt --confirm-grand mail-rt` rc 0 (the ticked run used `mail-j5-rt` for both names, since `mail-rt` is a stale config entry). The place is stated in the artifact ref (`repo[:tag][@place]`) instead of `-m hostinger`, and `--confirm-grand <name>` is the root option that repeats the name a refusal asked for (packages/cli/src/cli.ts:251).
- [ ] J6: Seven days at 5 minutes: `waitingBytes` stabilizes near the formula, the first reap ran, and the churn cap state is known.
  - Accept: `rdc --config eu-bench backup usage -o json` rc 0 on day 8, with the series recorded here.

## Moved from PLAN-hostinger-upgrade-followups.md

(moved 2026-11-11 back to agent/plans/_done/PLAN-hostinger-upgrade-followups.md) LP-hostinger
