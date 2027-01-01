# 01. Verified context

The tree as measured during discovery on 2026-12-07, with `file:line` evidence. Sources: the verified notes in `package/DECISIONS.md`, the lead verifications after each review round, and review rounds `package/02-review-r1.md` to `package/02-review-r5.md`, which mark each claim as verified by reading, seen in passing, or inferred. Paths are relative to the console root. Each citation is a hypothesis a writer re-reads before relying on it; line numbers drift.

This repository is public. Rows for holes not yet fixed carry the defect id, `file:line` and the intended fix, never trigger-level detail.

## Fork and isolation

| Finding | Evidence | Plan |
|---|---|---|
| A fork gets its own dockerd and its own loopback /26; egress defaults to `registry`, seeded before first start; there is no `--egress` at fork time | `private/renet/pkg/egress/policy.go:170`; `private/renet/cmd/renet/repository_fork.go:330` | FS2 |
| S3: `oifname "lo" accept` and `127.0.0.0/8 accept` in every egress mode, `none` included | `private/renet/pkg/egress/rules.go:123-125` | FS2 |
| S3: a failed policy seed is only a warning, so the fork starts unrestricted | `private/renet/cmd/renet/repository_fork.go:545-548` | FS2 |
| S3: no stored policy resolves to open; a grand repo is always open, with no apply-window restriction | `private/renet/pkg/egress/policy.go:253-258` | FS2, FD8 |
| Forks inherit crons and workers; `REDIACC_ROLE=fork` is exported to hooks but unused; scheduler parking is manual in the runbook | `.claude/commands/cve-patch.md:69` | FD6, FC2 |
| A read-only fork accepts writes into a RAM tmpfs overlay dropped at stop, so app-side writes (sessions, logins, audit logs) vanish; the reason S-C was rejected (F20) | `private/renet/pkg/repository/readonly.go:16-22` | none (rejected) |
| N4: CRIU dumps are written inside the repository and travel with a fork and with backups | `private/renet/cmd/renet/checkpoint_commands.go:225-229`; `private/renet/cmd/renet/repository_fork.go:71,425-445` | FD12 |
| GPU grants are per network id and do not follow a fork; an exclusive grant refuses a second holder | `private/renet/pkg/dockergrant/grant.go:8-26`; `private/renet/pkg/dockerpolicy/devices.go:110-121` | FD12 |
| Containers can write under `.rediacc/`: the Docker data root is `.rediacc/docker/data`; `.rediacc/compose-tmp` is sticky 0777 | `private/renet/pkg/repository/repository.go:102`; `private/renet/pkg/daemon/setup.go:119-124`; `private/renet/pkg/orchestration/lifecycle.go:35-37` | FD6, RH9 |
| The freeze verb refuses kube repos | `private/renet/cmd/renet/repository_freeze.go:155-156` | KA1 |

## Routes

| Finding | Evidence | Plan |
|---|---|---|
| A fork route is public at `{svc}-fork-{tag}.{repo}.{machine}.{base}` | `private/renet/pkg/router/routes.go:303-322` | FD17 |
| S2a: Tier-2 label routes carry no ownership or fork check; any repo's labels can claim any `Host()` rule on a shared machine (cross-repo and cross-team inside one org; no multi-org machines are planned) | `private/renet/pkg/router/routes.go:477-512` | FS3, FS5, FD7 |
| S2a: Tier-2 middlewares are copied unprefixed and merged globally while routers and services get the daemon-id prefix, so a repo can override another repo's same-named middleware | `private/renet/pkg/router/routes.go:510-536,539-542,612,644` | FS3 |
| Tier-1 already drops custom domains for forks; custom domains exist only as labels, with no registry to check against | `private/renet/pkg/router/routes.go:242,282`; `private/renet/pkg/compose/types.go:15` | FS5 |
| The freeze overlay assumes generated routers take Traefik's default priority, while label priority is copied with no clamp; the overlay reads HTTP routers only | `private/renet/pkg/proxy/freeze.go:49-52,246-271`; `private/renet/pkg/router/labels.go:296-302` | FS3, FD5 |

## Egress and outside calls

| Finding | Evidence | Plan |
|---|---|---|
| Egress holes as listed under Fork and isolation; reaching host listeners through `lo` is inferred, not yet tested | `private/renet/pkg/egress/rules.go:123-125` | FS2, FSL0 |
| No machine download cache, host catalogue or per-rehearsal upload budget exists | absence (grep) | RH6, RH7 |

## Merge and diff

| Finding | Evidence | Plan |
|---|---|---|
| S1: merge writes use `MkdirAll` plus `os.WriteFile`, which follow a symlinked directory in the target path; the walk skips only symlinked leaves | `private/renet/pkg/repomerge/merge.go:151-163,180-184` | FS1 |
| S4: the `PlanMerge` database guard exists but is not wired as a refusal; `repo merge --resolve` can copy database files today | `private/renet/pkg/repository/merge_plan.go:86-130` | FS4 |
| `repo diff` is file-level over LUKS image extents; named volumes are out of scope; entries carry no content hash or binary flag | `private/renet/pkg/repodiff/engine.go:20`; `private/renet/pkg/repodiff/filter.go:21-28`; `private/renet/pkg/repodiff/types.go:44-76` | FD1, FD2 |
| No behaviour, log or port comparison between forks; no Rediaccfile `test()` hook | `private/renet/pkg/rediaccfile/rediaccfile.go:239-247` | RH3, RH4 |
| Record-and-replay of fork steps on production is absent; 17 fork mechanisms exist (snapshot fork, commit and checkout, strategies S1 to S8, server upgrade rollback fork, cluster rehearse, release ladder, `restore --as`, DR rehearsal diff, dev fork plus diff plus merge) | `docs/design/05-feature-layer.md:41-56` | RH2, FA1 |
| The docs promise "new live environment becomes the latest clone", a promote whose write gap nothing addresses | `packages/www/src/content/docs/en/risk-free-upgrades.md` | FS9 |
| `cluster rehearse` is the closest existing primitive, cluster only, with live box B1 open | `packages/cli/src/services/cluster/cluster-fork.ts` | KR1 |

## Secrets and autostart

| Finding | Evidence | Plan |
|---|---|---|
| Repo secrets are a per-tag map KEY to {mode env or file, value}; values are tagged secret; forks get none from config | `packages/shared/src/config-schema/secrets-schema.ts:11,18-63`; `packages/shared/src/config-schema/sensitivity.ts:238` | FK4 |
| CLI `rdc repo secret list, get (digest), set, unset` with `--current` and `--rotate-secret`; audit is local only | `packages/cli/src/commands/repo-secret.ts` | FK3 |
| Web has only the generic config editor: write-only field, owner or admin one-leaf reveal after step-up, whole-config save, no per-key audit; `RepoDetail.tsx` has Actions and Live status tabs only | `private/account/web/src/pages/console/ConfigEditor.tsx`; `private/account/src/routes/console.ts:1488-1512` | FK2, FK5 |
| Reveal leak: `config edit --reveal` and `--dump --reveal` print unredacted repo secret values; the web `redactValue` reveals any secret leaf | `packages/cli/src/commands/config/edit.ts:78-79,447-457,503-505`; `private/account/web/src/components/config-editor/model.ts:43-47,201-209` | FK1, FK2, FKC1 |
| N1: autostart mounts by keyfile and runs `up()` with no env or file secrets; converge says "their env secrets are not known" | `private/renet/cmd/renet/repository_autostart.go:244-283`; `private/renet/cmd/renet/runtime_commands.go:83`; `private/renet/pkg/orchestration/lifecycle.go:31-33,413` | FS7, FD13 |
| Every daemon start wipes `containers/`; file secrets live on tmpfs at `/var/run/rediacc/net-<N>/secrets` | `private/renet/pkg/daemon/setup.go:578-590,636-647`; `private/renet/pkg/runpaths/runpaths.go:244` | FD13 |
| Kube repos' Rediaccfile runs with the distro admin kubeconfig, so a lifecycle function can read another namespace's Secrets on a cluster | `private/renet/pkg/kube/distro/k3s.go:158`; `private/renet/pkg/reporuntime/kube.go:46,672-677` | FS6 |
| Schedule timers seal the repo password to the machine key, the model for F36 sealing | `private/renet/cmd/renet/schedule.go` | FD13 |
| hostinger (read-only inspection, 2026-12-07): 45 days uptime, 19 repos, 11 autostart; `rdc repo secret list` returns no config-managed secret for any of them; apps keep credentials on the repo's own disk | session notes in `package/DECISIONS.md` | F8', F36 |

## Backups and disk

| Finding | Evidence | Plan |
|---|---|---|
| N2: a backup with no include list uploads every image in `repositories/`: grands, forks, commits and machine-made images, each behind the licence filter | `private/renet/cmd/renet/backup_snapshot.go:285-312,568`; `private/renet/pkg/chunkstore/repos.go:11-27`; `packages/cli/src/services/backup/backup-schedule-targets.ts:10-13,61-63` | FD10 |
| The fork-skipping function has only callers that pass `true`; the comments that say a fork is skipped from creation are wrong | `private/renet/cmd/renet/backup_license.go:76-101`; callers `backup_churn_probe.go:109`, `backup_restore.go:790`; comments `repository_fork.go:324-328,514-517` | FD10 |
| N3: no free-space check before a fork or a commit; the only pool floor is auto-grow's `max(10 GiB, 5%)` | `private/renet/cmd/renet/repository_maintain.go:48-53`; `private/renet/cmd/renet/repository_fork.go:452-482` | FD9 |

## Licences

| Finding | Evidence | Plan |
|---|---|---|
| Fork and commit check an installed repo licence for the new GUID before creating it, so a machine job with nobody online cannot make one | `private/renet/cmd/renet/repository_fork.go:190-193`; `private/renet/cmd/renet/repository_commit.go:87-90` | FD11 |

## Detection and feeds

| Finding | Evidence | Plan |
|---|---|---|
| No outdated detection, registry lookup or SBOM or inventory anywhere; OSV covers 16 components in Debian, Alpine and Go | `private/account/src/services/advisory/sources/components.ts:30-67` | DT5, DT6 |
| `data.rediacc.com` (R2 `rediacc-public-data`, EEUR) already exists for detector models, signed by renet `pkg/models` (manifest plus channel pointer, Ed25519, replay and downgrade checks); nothing is published yet (`stable.json` answers 404) | `private/renet/pkg/models/bundle.go:6-13,163,208` | DT2, DT4 |
| Origin mismatch: the CLI bundle reads `releases.rediacc.com/models`, renet reads `data.rediacc.com/models` | `packages/cli/src/services/server/bundle/models.ts:58-60`; `private/renet/pkg/models/source_http.go:15` | DT1 |
| S5: the CLI updater trusts a same-origin SHA-256 only, follows redirects to any scheme, and takes its base URL from the account pointer | `packages/cli/src/services/update/updater.ts:38-42,77-92,357-377,460-477` | UM1 |
| Templates in `packages/json/templates` (about 30 apps, plain tags) are not covered by the freshness gate, which covers Rediacc's own pins only | `scripts/gates/check-docker-image-freshness.ts` | DT3 |
| Sizes measured: reduced OSV rows with zstd are 204 KB for all of Alpine, 552 KB for all of Debian, 240 KB for Debian 12, about 1 MB for Ubuntu (estimate); the Trivy DB is 150.7 MB every 6 h; endoflife.date (MIT) dumps 490 products in 3 MB; OSV `modified` churns about 99% in 30 days, so deltas run on derived content | measured in discovery | DT3 |
| The babysitter has no advisory producer; `advisory.*` codes are declared only | `packages/shared/src/findings/babysit.ts:427` | DT9 |

## Approvals and policy

| Finding | Evidence | Plan |
|---|---|---|
| Passkey approvals are verified by the account server only and forwarded as "worker-attested" | `private/account/src/services/fix-approval.service.ts:14-17,379-422`; `private/account/src/routes/fix-approvals.ts:49-50,213-220` | AK3, AK5 |
| Member SSH pass keys are CLI files; no browser-held pass key exists | `packages/cli/src/services/account/ssh-pass.ts:1-19` | AK1 (I1) |
| The SSH authority already pre-signs every member's passes at each admin unlock, for 1 to 30 days | `private/account/web/src/lib/config-session/ssh-authority.ts:4-9`; `packages/shared/src/ssh-ca/passes.ts:1-10,26-29` | AK1 |
| The sealed `PolicyRule` is enforced client-side through `decide()`; `org_security_settings` is server-side and tighten-only | `packages/shared/src/policy/schema.ts:60-99` | FD14 |
| Nothing reaches renet from org settings except the org-signed SSH authority notice | `private/renet/pkg/sshca/notice.go` | FD14 |
| Org settings stack `AdvisorySettingsCard`, `TeamChecksCard` and `MachineKeyCard` in `OrganizationSettings.tsx`; new cards follow the settings-ui pattern | `private/account/web/src/components/settings/OrganizationSettings.tsx` | UX3 |
| Jobs are an unsigned local spool; a client reads results over SSH from a host whose key is pinned in the config | `private/renet/pkg/jobs/jobs.go:1-20`; `packages/shared/src/config-schema/schemas.ts:199,234` | FD15 |

## Clusters

| Finding | Evidence | Plan |
|---|---|---|
| NetworkPolicy ingress is enforced on stock k3s (spike e): same-node host traffic is exempt and hostNetwork pods bypass it; today's policy set is ingress-only by design | `docs/design/spec/05-k8s-templates-and-fork-hygiene.md:126`; `private/renet/pkg/reporuntime/kube_templates.go:53-56` | FC3 |
| The e2e suite checks only that the three policies exist | `packages/e2e-tests/tests/kube/15-k8s-repo.test.ts:635-642` | FCL1 |
| Per-kube-repo forks are a documented product feature | `packages/www/src/content/docs/en/kubernetes.md:26,62-68` | FC2 |
| Canary exists for clusters only, with live boxes open | PLAN-canary-on-clusters | KA (later) |

## AI fix flow

| Finding | Evidence | Plan |
|---|---|---|
| `composeFixPrompt` has no production caller | `packages/cli/src/services/ai/fix-prompt.ts:158` | FA5 |
| No client sends the `fix` context | `packages/cli/src/services/serve/ai-request-schemas.ts:212,262` | FA5 |
| "Fix with AI" sends a plain chat sentence | `private/account/web/src/pages/advisories/CaseDetail.tsx:157-166` | FA6 |
| `FIX_STRATEGIES` is data only | `packages/shared/src/advisory/strategies.ts:53-184` | FA2 |

## Claims that did not hold

- **"Scheduled backups skip forks"** was wrong. The snapshot path never calls the fork-skipping function; with no include list every image on the datastore is uploaded (round 4, section 2.1).
- **"renet keeps no secrets"** was refined. Config-managed env and file secrets are lost on a Docker restart or reboot and autostart starts without them (N1). On-disk credentials in the repo image persist, which is why hostinger survives reboots. Kube Opaque Secrets persist inside the cluster's data directory in the LUKS image.
- **"`config show --reveal` leaks repo secrets"** was wrong: it prints a summary of names and counts (`packages/cli/src/commands/config.ts:28-58,415-425`). The leaks are `config edit --reveal` and `--dump --reveal`, and the web reveal.
- **"Engine write counters prove a quiet window" (S-E)** was withdrawn: counters are statistics that reset at restart or by an admin. S-E survives only for apps without a database, by exact file comparison (`package/01-design-consult.md`, section "S-E re-checked").
- **"NetworkPolicy is unproven on k3s"** was refuted for ingress by spike e. Egress policies remain untested.
- **"The machine already holds last-start secrets in memory" (r2 F36)** was refuted by the autostart path above.
- **"Any repo can claim any host across tenants"** was narrowed to cross-repo and cross-team inside one org.
- **"A signed job result and an org-signed machine roster are needed for wave 1"** was half right: results are read over a pinned SSH channel and approvals bind a recipe hash, so no roster is needed for the first waves.

## Still needs a bench or live test

From `package/02-review-r4.md` section 4. The box that records each result is in the last column.

| # | Test | Decides | Box |
|---|---|---|---|
| 1 | Traefik's real precedence: two routers on one host; a label priority against the maintenance overlay; a TCP router on a shared entry point | S2a clamp value, S2b rule | FSL0 |
| 2 | A fork under egress `none` on an Ubuntu-default host: name lookup and host listeners | S3 scope | FSL0 |
| 3 | Three-way merge with a symlinked directory component | S1 control test | FSL1 |
| 4 | Reboot of a machine with an autostart repo that uses env secrets | N1 severity, F36 | FSL1 |
| 5 | A kube repo's lifecycle function reading another namespace's Secret | S7 control test | FSL1 (KVM fleet) |
| 6 | Egress-deny NetworkPolicy on the embedded k3s, including same-node host traffic | cluster rehearsal seal | FCL1 |
| 7 | Passkey on the supported phones and browsers without a session | phone approvals | PRF part dropped by I1 (the approval role needs no PRF); a device test remains |
| 8 | Shell and container egress separation with `--egress-shells bound` | F24'' no unknown hosts for AI commands | FDL1 |
| 9 | `repo commit` on a running grand repo; time for checkout, swap and start | F3 pause floor | FDL1 |
| 10 | Default backup schedule on a machine with forks and commits: what is uploaded and metered | N2 cost, skip-backup mark | FDL1 |
| 11 | Fork and commit creation with no client connected and no pre-installed licence | machine-job licences, air-gapped rehearsal | FDL1 |
| 12 | Share of shipped templates that start and pass health with empty or placeholder secrets | F8' default | RHL0 |
| 13 | One real CLI update per channel from an unsigned to a signed manifest | S5 rollout | UM6 |
| 14 | Whether pull, migrate and restore keep the repo GUID | F28' binding | FDL1 |

The cross-repo loopback proof (an F8' prerequisite) is also recorded under FDL1.
