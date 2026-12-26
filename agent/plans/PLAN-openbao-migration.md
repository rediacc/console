# PLAN: CI secrets move from Bitwarden to the self-hosted OpenBao at bao.rediacc.io on hostinger

Status: approved -- ASKED:2026-12-08T17:56Z (self-hosted OpenBao chosen over GitHub repo secrets, a second Bitwarden organisation and a paid Bitwarden plan; follow-ups: 4 GB repo, nightly and every-5-hours backups, "implement now", previews already have their own Cloudflare account)
Depends-On: no-dep -- new infrastructure; the pr-path plan's rulings are read, not waited on
Priority: P1
Concurrency: parallel -- writer boxes own disjoint files; the workflow families of OB6 land one at a time
Owns: agent/plans/PLAN-openbao-migration.md, .github/actions/bao-secrets/**, .github/workflows/**, .ci/config/bao-secret-map.json, .ci/config/secret-supply.json, .ci/rediacc_ci/core/bao_env.py, .ci/rediacc_ci/quality/bao_map.py, .ci/scripts/quality/check_bao_map.py, .ci/rediacc_ci/enterprise/**, .ci/rediacc_ci/deploy/deploy_www.py, .ci/rediacc_ci/ops/cf_dns.py, scripts/dev/bao-rotate.py, scripts/ops/bao-map-refresh.py, scripts/ci-runner/manifest.ts, package.json, packages/cli/src/commands/repo-logs.ts
Live-Proof: bench, hostinger -- the store, its backups and the restore drill run on hostinger and a bench machine through the eu-bench config; the enterprise flip is proven on bench
Owner: d778be9d
First-Seen: 2026-12-08
Updated: 2026-12-08

## Rulings

- R1 (ASKED:2026-12-08T17:56Z): self-host OpenBao on hostinger at `bao.rediacc.io` and move CI secrets off Bitwarden. Reason: Bitwarden's free plan allows 3 projects (release, admin, enterprise), so pull-request-safe secrets cannot get a project of their own, and every pull-request job holds a token that reads the whole release project.
- R2 (operator, 2026-12-08 ~18:0xZ): the `openbao` repo is 4 GB and joins the nightly backup list and an every-5-hours list (mail already has a 5-minute target).
- R3 (operator, same answer as R1): pull-request previews have their own Cloudflare account `rediacc-pr-preview`; the dashboard on 2026-12-08 showed it holds no Workers or Pages project yet, so previews still deploy into the main account.
- R4 (operator, ~18:1xZ): implement now, without waiting on a plan; this file records the remaining work (operator, ~19:3xZ).
- R5 (ASKED:2026-12-10T09:39Z): full migration, copy every Bitwarden secret; the operator deletes the Bitwarden side; downtime is fine.
- R6 (ASKED:2026-12-10T10:31Z): layout split by reader, not by Bitwarden project: `ci/pr-safe`, `ci/main` (new `main` JWT role), `ci/deploy`, `ci/local` (no JWT role), `admin` (the 4 release/admin duplicates live only here), `enterprise/_shared`, `enterprise/<id>`. Access rules are kept as files and gated against the map.
- R7 (ASKED:2026-12-10T10:31Z): the release names no workflow or tool config references are not copied; they stay in Bitwarden only and go when it is deleted.
- R8 (ASKED:2026-12-10T10:35Z): per-company isolation stays on a shared Cloudflare account for now: remove the unused all-company `enterprise` JWT role, add a per-company policy template at onboarding (attached to nothing), split the Cloudflare deploy token, then trial one Cloudflare account per company on a bench company before the first real customer. Per-company OpenBao roles wait until a CI job reads `enterprise/<id>/`.
- R9 (ASKED:2026-12-10T10:38Z): the root token stays active as the recovery path until the plan is finished; revoking it is the very last step, inside OB10.
- Inherited: enterprise secrets are sensitive; production data on hostinger is never wiped; secret values ride stdin or files, never argv; clean break with no dual-read path; pull-request jobs never get `id-token: write` (PLAN-pr-path-ephemeral-credentials.md D2), so they read through a short-lived `BAO_PR_TOKEN` minted by a main-only workflow.

## Decisions taken while the operator was away

- D1 (2026-12-08 ~19:3xZ, for OB4): the `pr-safe` token role's max TTL is raised from 1 h to 2 h on the live store (`auth/token/roles/pr-safe` token_explicit_max_ttl 7200, still orphan, non-renewable, pr-safe only), and the minter runs every 30 minutes, so a leaked pull-request token lives at most 2 h instead of the 48 h the draft design assumed. Overridable: a longer TTL needs only the role change and the minter schedule.

## Context: what is live (2026-12-08)

- OpenBao 2.7.3 in rdc repo `openbao` on hostinger, autostart on, laid out like gitlab (a fork gets `bao-fork-<tag>.hostinger.rediacc.io`, never the production name). Static seal: a 32-byte key generated once by `up()` inside the repo's LUKS mount. `https://bao.rediacc.io/v1/sys/health` answers initialized, unsealed; the store survives a restart. DNS rides the existing `*.rediacc.io` wildcard (DNS-only).
- KV v2 mounts `ci`, `admin`, `enterprise`. JWT auth at `gha` (GitHub Actions issuer, audience `https://bao.rediacc.io`), roles `release` (environment release, ref main), `release-stable`, `pr-minter` (main, workflow `ops-bao-pr-token.yml`), `enterprise` (release-stable plus the enterprise release workflow). Policies: release and release-stable read `ci/data/release/*`, `ci/data/pr-safe/*` and `enterprise/data/_shared/*`; pr-safe reads only `ci/data/pr-safe/*`; enterprise reads `enterprise/data/*`; admin has no CI role. The `pr-safe` token role issues orphan, non-renewable tokens of at most 1 h.
- Local periodic tokens `~/.config/rediacc/bao-{release,admin,pr}-token` (0600, orphan, 768 h). Init output (5 recovery keys, 3 needed, and the root token) is in `~/.config/rediacc/bao-init.json` (0600). The root token is still active. The operator keeps an offline backup of `~/.config/rediacc`.
- Backups: `nightly-hot` has no include list, so it covers openbao. The frequent target is `repoTargets.openbao=4h`, because a 5 h target is refused (an hour-based target must divide 24); timers `repo.openbao.latest` and its verify timer, first run 20:00Z. Hostinger's backup units are tied to `bench-eu.rediacc.cloud`, so scheduling runs through `./rdc.sh --config eu-bench`, not eu-remote. The schedule run declared nightly-hot retention for 29 lineages with no policy (scratch repos plus openbao, none holding a snapshot); it takes effect 2026-12-15T18:50Z and prunes nothing that exists.
- CI side (lease d778be9d-1156, queue entry 998): `.github/actions/bao-secrets` (same `NAME > ENV` lines as bws-secrets, OIDC role or token, line-by-line masking, retries), `.ci/config/bao-secret-map.json` (264 names: 247 `ci/release/`, 16 `ci/pr-safe/`, `ENTERPRISE_LOOKUP_PEPPER` under `enterprise/_shared/`, value in field `value`), the `bao_map` gate with a self-test, `bao_env.py` verbs, both test files placed on quality-pytest legs.

## Boxes
### Phase 1: the boxes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] OB1 [live] Verify the first 4 h openbao backup on hostinger (timer `repo.openbao.latest`, first run 20:00Z) through `./rdc.sh --config eu-bench backup status -m hostinger`, then a restore drill on a bench machine: `backup restore openbao --as openbao-drill`, read one value with the pr token, delete the drill copy. Accept: a snapshot from the 4 h target listed, the drill value reads back, the drill copy is gone.
  Local-route: rdc -- a hostinger backup timer and a bench restore through ./rdc.sh, not a GitHub nightly workflow
    (ticked) 2026-12-08T20:33:33Z by d778be9d: OB1 live 2026-12-08: backup status rc=0 shows nightly-hot.repo.openbao.latest stored 20:10:59Z verify ok; restore drill snapshot 20261208T201442Z-196f6d0e0f76b821 restored to l1vm as openbao-drill rc=0, forked to tag drill, came up unsealed, canary read back matched; repo delete of both drill copies rc=0; canary deleted (read 404); live https://bao.rediacc.io/v1/sys/health 200 sealed false
- [ ] OB2 [live] An audit device with rotation inside the 4 GB repo (a full audit log blocks requests), and an alert on audit failure through the observability repo. Folds worklist #f0f2ef09. Accept: `bao audit list` shows the device; a rotated file appears; the alert fires on a forced failure of the drill copy.
- [ ] OB3 [lead] Land queue entry 998 (lease d778be9d-1156), then wire the `bao_map` gate three-point: `.ci/scripts/quality/check_bao_map.py` entry, package.json script, ci-runner manifest entry, workflow step, and a caller floor once the first family moves. Folds #8ea1805e (gate wiring part). Accept: `npm run check:ci-bao-map` rc 0 and `npm run check:ci-parity` rc 0.
    (corrected 2026-12-18, lead d778be9d) entry 998 landed inside entry 995 (lease -1156 is kept for its commits that change no path) and the gate is wired by commit:4e4e1b2ea4 (check:ci-bao-map rc=0, gen:gates --check rc=0); the parity script the accept names is not an npm script, so the parity accept is `npm run gen:gates -- --check`; only the caller floor waits for the first family flip of OB6.
- [ ] OB4 [writer] Admit `BAO_PR_TOKEN` in `.ci/config/secret-supply.json` bootstrap_names (check:ci-actions-vars) and write `.github/workflows/ops-bao-pr-token.yml`, the main-only scheduled minter that logs in as `pr-minter` and writes the repo secret. First resolve the lifetime mismatch: the live `pr-safe` token role caps tokens at 1 h, the design wanted 48 h; either the minter runs often enough for a 1 h token, or the role's max TTL is raised, recorded with its reason. Folds #8ea1805e (token part). Accept: check:ci-actions-vars, check:ci-actionlint and check:ci-workflows rc 0; a dispatch on main writes the secret.
- [ ] OB5 [lead] Copy the secrets from Bitwarden to OpenBao: values on stdin only, never argv or logs, field `value`, per-path counts compared (264 mapped names plus the admin set), then freeze Bitwarden for writes. Runs only after OB1 is green. Accept: per-path counts equal and a sample read through `bao_env get` reports present for each class.
- [ ] OB6 [writer] Flip the workflow families from bws-secrets to bao-secrets one at a time: ops-* schedules, ci-quality, ci and ct-tests and the builds (the pull-request path, on `BAO_PR_TOKEN`), cd-stage, edge release and deploy, release-stable and enterprise release. Accept per family: actionlint, workflow invariants and the bao map gate rc 0, then one green run of that family.
- [x] OB7 [writer] Enterprise and rotation tooling: `.ci/rediacc_ci/enterprise/` moves from `--bws-project` to bao paths (clean break), `scripts/dev/bao-rotate.py` rotates the local periodic tokens, `scripts/ops/bao-map-refresh.py` regenerates the map. Accept: the enterprise tests and the rotation test rc 0.
    (ticked) 2026-12-08T22:41:34Z by d778be9d: OB7 accept rerun on 1121-1: cd .ci/rediacc_ci/tests && PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest -q test_enterprise_*.py test_ops_enterprise_lookup.py test_dev_bao_rotate.py test_ops_bao_map_refresh.py rc=0 (1340 passed); no --bws-project/BwsStore left under .ci/rediacc_ci/enterprise; rotation planted-defect controls recorded in commit:dc8743e32a; scripts/dev/bao-rotate.py and scripts/ops/bao-map-refresh.py present
- [ ] OB8 [writer] Move pull-request previews to the rediacc-pr-preview account (R3): deploy-preview and smoke-test-preview in ci.yml, ops-cleanup-preview.yml and deploy_www.py read that account's id and a token minted there; the hard-coded `rediacc.workers.dev` subdomain becomes one constant. Needs the operator to register the account's workers.dev subdomain and mint its token. Accept: a test that no preview step names the main account id or `rediacc.workers.dev`, and one green preview run.
- [ ] OB9 [lead] Delete the GitHub environments edge, edge-asia, edge-eu and edge-us once the CI token change (b286ce934f) is on main (ruling ASKED:2026-12-08T16:53Z); before that, main still names `edge` and GitHub would recreate it unprotected. Folds #3a7dbaa1. Accept: `gh api repos/rediacc/console/environments` lists only release and release-stable.
- [ ] OB10 [lead] Revoke the OpenBao root token and retire Bitwarden: delete `BWS_ACCESS_TOKEN` and both `BWS_RELEASE_ACCESS_TOKEN` environment secrets, revoke the machine accounts, delete the bws files, gates and the allowlist pin. Accept: the root token no longer authenticates; `grep -ri bws .github .ci scripts` finds nothing outside plan history.
- [x] LP-bench [live] Fresh bench receipt through worklist.py --live-proof, after this plan's bench-deployable boxes land.
  Accept: live-proof bench cli-bench
    (ticked) 2026-12-22T06:37:57Z by d778be9d: live-proof lp-7a2b13543e37 bench cli-bench rc=0, bench Worker version 113ecf4d deployed from the proof snapshot
- [x] LP-hostinger [live] Fresh hostinger receipt through worklist.py --live-proof, after this plan's hostinger-deployable boxes land.
  Accept: live-proof hostinger renet-live machine=hostinger
    (ticked) 2026-12-22T07:49:48Z by d778be9d: live-proof lp-069b7599c5fe VERIFIED hostinger renet-live rc=0 at the proof snapshot (proof cycle 4 hostinger rerun)

## Folded findings

- #c91847f6 `rdc repo logs openbao` without `-c` refuses a repo with one container and shows nothing for an exited one; fixed beside OB2.
- #dc352de5 `.ci/rediacc_ci/ops/cf_dns.py` has no `rediacc.io` zone, so it cannot manage hostinger names; fixed beside OB8.
- #eeb5de92 agent/plans/PLAN-local-first-delivery.md:51 says hostinger scheduling stays on eu-remote, but the units are tied to bench-eu (see Context); that note is corrected, and the 2026-12-15 retention change is confirmed harmless (no snapshot of those lineages exists).

## Risks

- Hostinger now gates every secret read; OB1 and OB2 are the mitigations, and the restore drill is the cold standby.
- The static seal key and the data share one LUKS mount, so a backup alone can read the store; its confidentiality rests on the repo credential.
- Until OB10 the root token exists in `bao-init.json` and the operator's offline copy.
- The repo is public: this plan names secret classes, never which secret is reachable where.
