# Fork-based upgrades: adversarial second review, round 3 (2026-12-07)

Challenges 02-review-r1.md and 02-review-r2.md. Read-only; no repo file was edited and nothing was run live.

Evidence marks: **[V]** = read in code or docs by me this round. **[S]** = found by a round-3 sub-agent at the cited lines; the ones marked **[S+V]** I re-read. **[I]** = inferred. Paths are relative to `/home/developer/console`; `renet/` means `private/renet/`.

---

## 0. Verdict

1. Rounds 1-2 are right on the defects. Of the ten claims I re-checked, seven hold, two are refuted and one is half right.
2. **Refuted: "whether the embedded k3s enforces NetworkPolicy is unproven".** It was proven by spike e on stock k3s v1.36.2, and the result is written into the design spec. This removes a gate round 2 put in front of the cluster work.
3. **Refuted: the premise of F36.** renet holds no secret material in memory for a running repository. Env-mode secrets are not kept anywhere on the machine, and an autostart repository comes up after a reboot without them. F36 is new machinery, and the reboot case is a present-day defect nobody listed.
4. **Round 2 over-built the approval chain.** An org-admin-signed, per-member, time-limited credential already reaches every machine: the SSH pass. A new approver roster, WebAuthn verification in Go and a machine roster are not needed.
5. **Round 2 over-built history protection.** `.rediacc/` holds the Docker data root, so it cannot be kept out of containers' reach. The account server already has a hash-chained audit log with a verifier. Use that as the evidence of record.
6. **Both rounds missed five things that change scope:** scheduled backups upload every fork and commit; there is no disk check before a fork or commit; CRIU dumps carry the parent's memory into a fork; GPU grants do not follow a fork; no tier ruling exists for unattended applies.
7. **Kubernetes: "later wave" is too late for rehearsal.** Per-repo cluster forks are documented and proven; a cluster rehearsal needs less new code than the Docker one. Unattended apply on clusters should stay out.

---

## A. Top 10 load-bearing claims, verified or refuted

| # | Claim (round) | Result | Evidence |
|---|---|---|---|
| 1 | F36: the machine "already holds" last-start secrets and can reuse them from memory (r2 2.8, marked inferred) | **Refuted.** | Autostart mounts with a keyfile, then `SetupDocker`, `EnsureEnvrc`, `UpServices`; no secret is loaded (`renet/cmd/renet/repository_autostart.go:244-273`) **[V]**. `up()` gets env secrets only from the parent process environment (`renet/pkg/orchestration/lifecycle.go:31-33,413`) or a map staged inside one renet process (`renet/pkg/reporuntime/docker.go:136-145`) **[V]**. Converge says of repos missing from the payload: "their env secrets are not known" (`renet/cmd/renet/runtime_commands.go:83`) **[V]**. `relocateLegacySecrets` (`:431-434`) covers a daemon restart only; its target is tmpfs **[S]**. |
| 2 | Containers can bind and write `.rediacc/` (r1 A.7, inferred from absence) | **Verified, and stronger.** | No `.rediacc` rule in `renet/pkg/compose/validate.go` or `renet/pkg/dockerpolicy` (grep) **[V]**; own-mount binds pass (`dockerpolicy/policy.go:854-860`) **[S]**. The Docker data root is `.rediacc/docker/data` (`renet/pkg/repository/repository.go:102`, `renet/pkg/daemon/setup.go:119-124`) **[V]**, so named volumes already live there. `.rediacc/compose-tmp` is sticky 0777 (`lifecycle.go:35-37`) **[V]**. The Rediaccfile has the whole mount read-write (`renet/pkg/orchestration/up_down_workflows.go:554`) **[S]**. |
| 3 | NetworkPolicy enforcement on the embedded k3s is unproven (r2 3.2, open item 3) | **Refuted.** | "VERIFIED by spike e on stock k3s v1.36.2. The embedded network policy controller (kube-router lineage) is active with the default flannel backend ... default-deny blocked a cross-namespace pod curl" (`docs/design/spec/05-k8s-templates-and-fork-hygiene.md:126`) **[V]**. No flag disables it (`renet/pkg/kube/distro/k3s.go:132-170`; `cmd/renet/kube_install.go:69-78`) **[V]**. Two stated limits: same-node host traffic is exempt, and hostNetwork pods bypass it (same line). The e2e suite checks only that the three policies exist (`packages/e2e-tests/tests/kube/15-k8s-repo.test.ts:635-642`) **[V]**. Egress policies were not part of the spike **[I]**; today's set is ingress-only "by design" (`renet/pkg/reporuntime/kube_templates.go:53-56`) **[V]**. |
| 4 | Freeze overlay can be outranked; TCP is never covered (r2 1.1) | **Verified.** | `FreezePriority = 1 << 30` on the assumption "Generated routers take Traefik's default" (`renet/pkg/proxy/freeze.go:49-52`) **[V]**; label priority is copied with no clamp (`renet/pkg/router/labels.go:296-302`) **[V]**; overlay reads `routes["http"]` only and only routers the repo owns (`freeze.go:246-271`) **[V]**. Real Traefik precedence is still **[I]**. |
| 5 | CLI updater trusts a same-origin SHA-256 only (r1 0.8, r2 S5) | **Verified.** | Hash and URL come from one manifest (`packages/cli/src/services/update/updater.ts:460-477`) **[V]**; only a SHA-256 compare (`:375-378`) **[V]**; no signature code in the file (grep) **[V]**; redirects are followed to any scheme (`:77-92`) **[V]**; base URL is overridable from the account pointer (`:38-42`) **[V]**. |
| 6 | A team admin cannot hold the org signing key (r1 A.4) | **Verified, but the conclusion drawn is incomplete.** | "sealed to each owner's and admin's member key ... the server hands no seal to a member" (`private/account/web/src/lib/config-session/ssh-authority.ts:4-9`) **[V]**. Missed: that same authority already pre-signs **every member's** SSH passes at each admin unlock, for 1 to 30 days (`packages/shared/src/ssh-ca/passes.ts:1-10,26-29`) **[V]**, with a per-member principal `<kind>:<id>` (`packages/shared/src/ssh-ca/certificate.ts:10-13,39-43`) **[V]**. See B.3. |
| 7 | Passkey approvals are verified by the account server only (r1 A.4) | **Verified.** | `verifyAuthenticationResponse` with `requireUserVerification: true` runs in the service (`private/account/src/services/fix-approval.service.ts:379-422`) **[V]**; the approver role is re-checked there (`:14-17`) **[V]**; the result is forwarded as a "worker-attested" approval (`private/account/src/routes/fix-approvals.ts:49-50,213-220`) **[V]**. |
| 8 | Tier-2 routes have no ownership check (r2 1.1) | **Verified; "cross-tenant" is overstated.** | `GenerateTier2Routes` reads labels and service IP only (`renet/pkg/router/routes.go:477-512`) **[V]**. But no plan or code puts several orgs on one machine **[S]**; two teams of one org can share a machine, and teams are "server-side access control ... not cryptographic isolation" (`CLAUDE.md:177`) **[S]**. So the exposure is cross-repo and cross-team inside one org. Also missed: Tier-1 already drops custom domains for forks (`routes.go:242,282`) **[V]**, and custom domains exist only as labels (`renet/pkg/compose/types.go:15`) **[V]**; there is no registry to check against. |
| 9 | Egress `none` leaks through loopback; a failed seed leaves the fork open (r1 A.6, r2 S3) | **Verified.** | `oifname "lo" accept` and `127.0.0.0/8 accept` in every mode (`renet/pkg/egress/rules.go:123-125`) **[V]**; failed seed is a warning (`renet/cmd/renet/repository_fork.go:545-548`) **[V]**; no stored policy resolves to open (`renet/pkg/egress/policy.go:253-258`) **[V]**. Reaching host listeners through `lo` is still **[I]**. |
| 10 | No signed job result, so a machine signing key and an org-signed machine roster are needed (r1 A.1, r2 F1') | **Half right.** | Jobs are an unsigned local spool (`renet/pkg/jobs/jobs.go:1-20`) **[V]**. But a client reads the result over SSH from a host whose key is pinned in the config (`packages/shared/src/config-schema/schemas.ts:199,234`) **[V]**, and approvals bind a recipe hash, not a result. No party in the design must trust one machine's result on another machine's word **[I]**. The roster is not needed for wave 1. |

Two smaller confirmations: per-kube-repo forks are a documented product feature (`packages/www/src/content/docs/en/kubernetes.md:26,62-68`) **[V]**; the freeze verb refuses kube repos (`renet/cmd/renet/repository_freeze.go:155-156`) **[V]**.

### New defects found while checking

| Id | Finding | Evidence | Severity |
|---|---|---|---|
| N1 | An autostart repository restarts after a reboot with no env-mode secrets and no file secrets. Compose then sees empty values; containers are recreated with them or fail **[I]** for the effect. | Row 1 above | High for any customer using both features; decides F36 |
| N2 | A scheduled backup with no include list uploads every image in `repositories/`; forks and commits are images there. A `name` include covers "the grand and its forks". | `renet/cmd/renet/backup_snapshot.go:285-287`; `renet/pkg/chunkstore/repos.go:14-24` **[S+V]**; `packages/cli/src/services/backup/backup-schedule-targets.ts:10,60` **[S]** | Medium: cost, quota and secrets-in-backup |
| N3 | No free-space check before a fork or a commit. The only pool floor is in auto-grow, whose comment calls pool ENOSPC "catastrophic for every repo at once". | `renet/cmd/renet/repository_fork.go:452-482`; `renet/pkg/repository/lifecycle.go:425-447` **[S]**; `renet/cmd/renet/repository_maintain.go:46-51` **[S+V]** | High for this program |
| N4 | CRIU dumps are written to `.rediacc/checkpoint` inside the repository and are inherited by a fork and by backups. They hold process memory, env secrets included. | `renet/cmd/renet/checkpoint_commands.go:225-229`; `repository_fork.go:71,435` **[S+V]** | High for F8 ("forks get none") |

---

## B. Over-engineering check

Scale: **keep** = necessary and proportionate; **cut** = simpler option meets the goal; **split** = part now, part later.

### B.1 Security items S1-S9

| Item | Verdict | Why, and the simpler option |
|---|---|---|
| S1 merge path confinement | keep | Small, no behaviour anyone relies on. |
| S2 route ownership | **split** | Round 2's rule needs an ownership registry that does not exist and a ruling (their Q2), and it changes a documented feature for every custom-domain repo. **S2a, now, no ruling needed:** prefix middlewares and TLS options with the daemon id; clamp label priority below `FreezePriority`; limit entry points to the web pair and the repo's own ports; for a fork, drop any label router whose host is outside the fork's name space (the rule Tier-1 already applies at `routes.go:282`), reading fork status from state. **S2b, with the program:** two repos claiming one host: the earlier holder keeps it, the later is dropped and reported. No registry, no admin upkeep. A config registry is justified only if several orgs ever share a machine, which is not planned. |
| S3 egress `none` holes | keep | The program's seal depends on it. Fail-closed seed is a few lines. |
| S4 merge database refusal | keep | Wires a guard that already exists. |
| S5 signed update manifest | keep, **own plan** | It is the root of every signed feed. It is release-pipeline work with a two-release rollout and a live proof per channel; bundling it delays S1-S4. |
| S6 docs | keep | Note the cost: four pages in 13 locales. |
| S7 namespace-scoped kubeconfig | keep | Use the existing grant store pattern (`/etc/rediacc/grants`, `renet/pkg/dockergrant/grant.go:10-24` **[S]**) for repos that need cluster-scoped kinds, instead of a new allow-list mechanism. |
| S8 keyed digest | **cut** | A member who can open the config holds the plaintext (round 2's own point in F12'). The only party helped by the unsalted digest is the account server, through audit events. Simpler: audit events carry key name and a change counter, never a digest; the stub stays client-side. No `config edit` round-trip break. |
| S9 gc keep mark | keep | Already ruled as F29 (7). |

### B.2 F9'/F19' standing approval

- **Keep the reframing.** It resolves real conflicts with PLAN-ai-security-fixes-mobile lines 75, 95, 128.
- **Challenge the lawyer gate.** LG2 covers "both modes", the window and the machine key, each of which hands a config key to a non-person (`agent/plans/PLAN-ai-security-fixes-mobile.md:98-99,351`) **[V]**. A standing approval runs no model and holds no config key; it is closer to a backup schedule. Round 2 extended the gate by analogy **[I]**. Whether it applies is a legal call for the operator; it should be asked, not assumed. It does apply if production secrets get sealed to the machine (B.6).
- **"Version named by the signed feed" is too narrow.** Customer images outside the template catalogue and the end-of-life list are named by no feed, so the rule would never fire for them and plain maintenance upgrades (brief, scope 3) fall back to a tap every time. Simpler guard rails with the same safety: same registry and repository, same major line by parsed tag, minimum image age, rehearsal passed. Feed-named becomes a bonus that may shorten the age.

### B.3 F28'/F35'/F6' approver roster and WebAuthn in renet

Round 2's design adds: a per-team roster of passkey credentials in the signed policy, roster upkeep by org admins, and a WebAuthn assertion verifier in Go. Three problems:

1. **renet does not know teams.** There is no machine table and no repo-to-team mapping on the machine **[S]**; team scope is server-side everywhere else (`CLAUDE.md:177`). A per-team cryptographic roster would be stronger than every other team boundary in the product, and needs a second signed object (repo to team) to mean anything.
2. **Admin upkeep.** Each new approver device needs an org admin signature. The operator ruled against lists that admins maintain (F24).
3. **A signed per-member credential already exists.** The admin's unlock pre-signs every member's passes for the org horizon (row 6).

**Simpler option (recommended): an approver pass.** Add a pass kind `approver` to the existing presign: the admin's unlock signs one for each org owner, org admin and team admin, automatically, with the member id as principal. An approval is that member's pass key signing (org, repo GUID, recipe hash, summary hash, not-after). renet checks an SSH certificate and one Ed25519 signature, both already in its dependencies. The passkey tap stays as the step-up that releases the pass in the browser. Team membership stays a server check, as today. Cost: a new approver can act after the next admin unlock, the same delay passes already have.

**Even simpler, if the operator accepts fewer approvers:** unattended and standing approvals need an org admin's signature (they hold the key now); attended applies run through the approver's own session, where the machine sees that member's pass. Team admins tap; org admins sign rules.

Keep from F6': the serial and not-after on the policy object. Both are cheap copies of `renet/pkg/sshca/notice.go`.

**Cut: the machine signing key and org-signed machine roster** (F1'), for the reasons in A row 10. Revisit when a second machine must trust a result.

### B.4 F27' chained history

Cut items 1-3. `.rediacc/` cannot be put out of containers' reach as a whole (A row 2). Chaining plus a head in the journal plus a head in the config is three stores to keep consistent, to detect deletion of a file that grants nothing.

Simpler: the in-repo file is a convenience copy, declared non-authoritative. The evidence of record is the account server's audit log, cloud or on-prem, which is already hash-chained per org per day with an independent verifier (`private/account/src/db/schema.ts:1040-1061`; `agent/plans/PLAN-console-audit-r2.md:39-41`) **[S]**. renet reports each rehearsal and apply the way it reports backups, with an offline spool (`renet/cmd/renet/backup_report.go:31-35,62-110`) **[V]**. Keep round 2's one useful line: recipe contents read from the repo are used only when their hash matches an approval.

### B.5 F24' data-less fetch step

Not buildable as a general rule **[I]**. Most fetches that matter happen while the data is mounted (a migration that downloads a plugin). The ruled cache is a name-based pass-through (D4) and the operator ruled out TLS interception (F24), so a data-less step cannot pre-fetch what the sealed run will later ask for over TLS. In practice F24' equals "unknown hosts wait for a person", which the operator rejected.

Also missing from round 2's risk argument: production egress is always open (`policy.go:253-258`) **[V]**. Code that would leak `.env` from the fork can already do so from production. The new exposure is only (a) the new image version and (b) commands the AI runs. So: keep F24 as ruled; add the per-repo daily caps and "never widens production"; deny unknown hosts to the AI's shell in an experiment, allow them to the repo's own containers **[I]** that the two can be told apart by cgroup.

### B.6 F36 secrets with nobody online

Round 2's wording describes a reuse; A row 1 shows it is a new store. Options, simplest first:

1. **Seal at approval time with the schedule mechanism.** `renet schedule` already seals a job's repository password to the machine key and accepts a blob sealed by the client (`renet/cmd/renet/schedule.go:4-8,165-190`) **[V]**. When a person approves, their client seals the env secrets for that one apply job. Survives a reboot; bound to one job; deleted on use or expiry. For autostart repos the machine already holds the LUKS keyfile in clear (`renet/pkg/credentials/keyfile.go:19-39`) **[V]**, so nothing new is exposed to root.
2. A tmpfs stash at `up` time (round 2's F36). Precedent: job env on tmpfs (`jobs.go:17-20`) **[V]**. Lost at reboot; holds every repo's secrets all the time rather than one job's.
3. Unattended applies only for repos with no config secrets.

Standing approvals have no approval moment; for them option 1 seals when the admin signs the rule and re-seals when a secret rotates. That is the case the lawyer text should cover.

Fix N1 either way: decide whether autostart repos may keep sealed secrets, or document that they need a client after a reboot.

### B.7 The rest

| Ruling | Verdict |
|---|---|
| F1'/F1a rehearsal versus experiment | keep; it is a clarification, not machinery |
| F31' until the end of the next window, max 7 days | keep; word it as "24 hours, or the end of the next window if that is later, at most 7 days" so the operator's 24 h stays the default |
| F12'/F8'/F17' | keep; restrictions only |
| F2 "fetch all shards" | cut; fetching only matching shards leaks image OS releases to a public bucket's logs, a low-value signal, and all shards for npm is 223 MB raw (r2 item 23) |
| F32 phasing | keep |

---

## C. What both rounds missed

**C.1 Multi-tenant machines.** No plan puts several orgs on one machine **[S]**. `PLAN-enterprise-isolation.md` is separate cloud infrastructure per company; `PLAN-sandbox-tenant-separation.md` separates repos on one machine and is fully ticked **[S]**. Two teams can share a machine and nothing stops two team configs listing one host (`packages/shared/src/config-schema/schemas.ts:306`) **[S]**. Consequences: windows and max pause are per org policy but a machine may serve two teams with different windows; applies must queue per machine; one team's rehearsal can fill the pool for the other (C.2).

**C.2 Backups, quotas, disk.** N2 and N3. One rehearsal makes B, the experiment forks, R, P and per-step commits (D3). A database rebuild rewrites every block, so P plus the rebuilt copy is twice the repository. Needed in the foundation wave: (a) a pool-floor preflight before every fork and commit made by a machine job, reusing the auto-grow floor, and a low-water abort during the run; (b) machine-made images carry a "do not back up" mark that `EnumerateRepoGUIDs` callers honour, except P, which should be backed up only if the admin asks; (c) a cap on rehearsal images per repo. Forks never count against the repository cap and are licensed for 7 days (`agent/plans/PLAN-pricing-seat-repo-caps.md:16`) **[S]**: a "keep for review" fork older than 7 days loses its licence, and R16's "newest 5" rule (r1 A.2) will remove P.

**C.3 Tiers.** No tier ruling covers scheduled jobs, unattended modes or compliance **[S]**. Facts: FREE and COMMUNITY have one machine, `auditLog: false`, 24 h backup keep and 15 minutes of executor a day (`packages/shared/src/subscription/constants.ts:124-351,627-631`; small-model-ai R53) **[S]**. Proposal: detection, rehearsal and tapped applies on every tier (machine jobs cost Rediacc nothing); standing approvals from PROFESSIONAL, because the audit log is their evidence trail; compliance export on BUSINESS and ENTERPRISE.

**C.4 CRIU.** N4. A rehearsal fork must be made without `--checkpoint` and must delete `.rediacc/checkpoint` before first start; containers labelled `rediacc.checkpoint=true` get extra capabilities (`renet/pkg/compose/wrapper.go:382`) **[S]** and should lose them in a rehearsal.

**C.5 GPU.** Devices are granted per network id; a fork has a new id and no grant; an exclusive grant refuses a second holder (`renet/pkg/dockerpolicy/devices.go:10-15,118`; `renet/pkg/dockergrant/grant.go:10-24`) **[S]**. A GPU repo's rehearsal fails for a reason unrelated to the upgrade. Rule: a repo with an exclusive grant is "not rehearsable beside production" and goes to S-A or S-H; a shared grant is lent to the rehearsal fork by the job and withdrawn at discard. S-D's swap must move the grant.

**C.6 Chat surfaces.** Today a case is a table row, a detail panel with "Fix with AI", a chat in the "Automated" sidebar group, and approver cards (`private/account/web/src/pages/advisories/Advisories.tsx:36,70-162`; `CaseDetail.tsx:157-166,274-281`; `components/sidebar/automated-chats.ts:1-4`; `QuestionCard.tsx:55-67`) **[S]**. Nobody has drawn a change case. It needs these states, each a deterministic message with no model call: found, rehearsing (job progress), result (diff summary, pause estimate, outside effects per F23), waiting for approver, scheduled (run time, cancel), applied or rolled back, late-rollback offer (F13). One chat per problem (the existing plan) will flood: group by repo and target version, with the advisories it closes listed inside. Deterministic messages are human-facing, so they are translated UI strings keyed by code; renet must emit codes, not English.

**C.7 Audit and compliance (F4).** Covered in B.4. Retention is 90 days unpaid, 730 paid; visibility is PROFESSIONAL and up **[S]**. No compliance export plan exists **[S]**; the forensics program's export and "verify evidence" (`agent/programs/breach-forensics/02-decisions.md:31-32`) **[S]** is the pattern to reuse.

**C.8 A failed apply at 3 a.m.** Jobs do not phone home (`renet/pkg/jobs`, grep) **[S]**. Existing pieces: backup reports with a spool, a server-side dead-man check (`private/account/src/services/backup-storage.service.ts:332`) **[S]**, Web Push and FCM, and the `agent-stopped` finding path. Needed: every unattended apply reports start and outcome; the server knows the window, so "no outcome by window end plus grace" raises a finding and a push. Three outcomes need different urgency: applied (notice), rolled back to P (notice next morning), restore failed and production is down (push now, to org admins too). No outbound webhook exists for customers' own pagers **[S]**; on-prem installs with no push service get email only. State it.

**C.9 Free tier.** A free org can run detection and `rdc repo rehearse` from the CLI without limit; the AI experiment loop dies at 15 minutes. With `auditLog: false` there is no evidence trail, which is one more reason to keep standing approvals off there.

**C.10 Translation.** L1: human-facing strings ship in all 13 locales inside the plan that adds them; R2: no pending-translation state; R7: AI-facing text is English only (`agent/programs/small-model-ai/02-decisions.md:11-25,155`) **[S]**. renet has its own 13 locale files (`renet/pkg/i18n/locales/`) **[V]**. Every new renet message, web string, doc section for each new page (`private/account/CLAUDE.md:306`) **[S]** and each popup's text is times 13. The run-animations program F18 leans on has 16 of 35 boxes open, including its i18n keys and e2e (`agent/plans/PLAN-run-animations.md`) **[S]**. Put the popups in a late wave after that program lands; ship a static, translated comparison table first. Reduced motion is already ruled there (static end frame).

**C.11 Gates and CI cost.** Each new renet function needs a tier map entry, contract regeneration, a CLI pair, e2e coverage and the VM check tier (`.claude/agents/renet-dev.md:42-54`) **[S]**; renet changes are live-proven on one bench only; a capped regression demand becomes debt that fails the branch (`CLAUDE.md:48`) **[S]**. The program as ruled adds roughly eight machine verbs **[I]**. Prefer one verb family with subcommands and one result format. Count live-proof boxes per wave in the plan headers; S2 and S5 each need one.

---

## D. Kubernetes: challenge to round 2's table

Round 2 says: detection now, rehearsal and apply in a later wave gated on boxes B1, V1 and the canary boxes, plus a NetworkPolicy proof.

**Where that is wrong.**
- The NetworkPolicy proof exists (A row 3). Only the egress direction needs a bench check.
- Gating on B1 (whole-cluster rehearse) and the canary boxes is a category error by round 2's own finding: the per-repo fork is the base, and it is proven (suite 15 test 6, r2 table).
- The docs sell "forks copy data instantly" for cluster repos and `rdc cluster rehearse` (`packages/www/src/content/docs/en/kubernetes.md:15,62-77`) **[V]**. A program called fork-based upgrades that cannot rehearse on a cluster contradicts the product page.

**Cluster primitives that make steps easier than on Docker.**

| Step | Docker | Cluster | Evidence |
|---|---|---|---|
| Seal the fork's network | nftables per cgroup, loopback holes (S3) | One egress NetworkPolicy per fork namespace; the controller already enforces ingress | A row 3; egress **[I]** |
| Health after upgrade | No `test()`; health is app-specific | Rollout complete and pods Ready is already the fallback health | `renet/pkg/reporuntime/kube.go:444-452` **[V]** |
| Rollback point | Commit of a LUKS image | CSI `CreateSnapshot` per volume (reflink after sync) and restore from a content source | `renet/pkg/kubecsi/controller.go:280-330` **[V]**; restore **[S]** from r2 |
| Short stop | Freeze verb | Scale to zero keeps the namespace; not built, freeze refuses kube | `repository_freeze.go:155-156` **[V]** |
| Apply an image change | Recipe replays compose edits | A Deployment image patch is declarative; the rollout and `helm rollback` verbs exist in the wrapper | `renet/pkg/kube/helm.go:9-22` **[V]** |
| Scheduler parking | Manual | Set `suspend: true` on CronJobs in the fork namespace | **[I]** |
| Route hijack | S2 | Not possible through annotations | r2 3.2 |

Harder on clusters: no repo-level diff, no detached compound job, no stop-and-keep, secrets readable until S7.

**Recommended cluster scope, by wave.**

| Wave | Cluster content | Depends on |
|---|---|---|
| Security plan | S7 (namespace-scoped credential). | none |
| Foundation | Image inventory from pod image ids; fork role from state; CronJob suspension in fork namespaces; egress-deny NetworkPolicy for fork namespaces with one bench proof. | S7 |
| Rehearsal wave (same wave as Docker) | **Per-repo rehearsal on clusters:** fork the namespace, apply the image change, wait for rollout, compare readiness and restarts with a control fork, discard. Result uses the shared format. No repo diff: the comparison is manifests as text plus rollout status. Stateless and single-volume repos first. | Foundation |
| Apply wave | **Tapped apply only:** snapshot each volume, patch the image, wait for rollout, on failure restore snapshots and roll back the manifest. Stateless Deployments use the native rolling update with no stop. | scale-to-zero stop; snapshot-set restore verb |
| Later | Per-volume data diff; unattended applies; canary as a strategy for stateless services. | open cluster boxes |
| Out of scope | Merge on cluster repos; whole-cluster rehearse as an upgrade base. | |

Disagreement with round 2: rehearsal on clusters belongs in the main rehearsal wave, not behind the cluster live-proof backlog. Agreement: unattended applies on clusters stay out.

---

## E. The ten decisions that matter most

Recommended option first. "r2" = round 2's question number.

**1. Ship a small security plan ahead of the program? (r2 Q1; amends F10)**
Why it matters: these defects affect customers who never fork or upgrade.
Example: a merge can write outside the repository; a "sealed" fork can still look up internet names; on a cluster every repo holds the admin credential.
1. **S1, S2a, S3, S4, S7 now; S5 as its own release-pipeline plan; S2b, S6, S9 with the foundation wave; S8 dropped (recommended).**
2. S1-S7 as one plan now (r2).
3. Keep F10.
*Differs from r2:* smaller plan, no ownership ruling needed first, S5 not allowed to delay the rest.

**2. How does the machine know an approval is real? (r2 Q4; F28, F35, F6)**
Why it matters: today a compromised account server can say "approved" with no tap.
Example: a team admin taps to approve the GitLab upgrade.
1. **Approver pass: the org admin's normal unlock also signs an approval credential for each team admin, as it already signs their SSH passes; the machine checks that signature (recommended).**
2. Org admins sign unattended rules; tapped applies run in the approver's own session.
3. Org-admin-signed list of approver passkeys; the machine checks the tap (r2).
4. The machine trusts the account server.
*Differs from r2:* same protection, no new list for admins to maintain, no passkey verifier in the machine agent.

**3. What does "applies with nobody present" mean? (r2 Q3; F9, F19)**
Why it matters: existing rulings say production changes wait for a team admin.
Example: `redis:7.2.4` to `7.2.5` on `shop`, rehearsal passed, Sunday 02:00.
1. **Standing approval signed once by an org admin: same registry and name, same major line, minimum image age, window, max pause; no model runs. Database rebuilds need a tap unless the rule names them (recommended).**
2. As 1, limited to versions the signed feed names (r2).
3. F9 as ruled.
4. Every apply needs a tap.
*Differs from r2:* the feed-named limit would exclude most customer images and all plain maintenance upgrades.

**4. Does a standing approval need the lawyers before it can be switched on? (new)**
Why it matters: round 2 assumed yes; that blocks the program's main promise on an open operator-only box.
Example: the existing gate covers modes that hand a config key to an agent; this one runs a fixed script on a schedule.
1. **Ask the lawyers once, in parallel; build it default-off with its own consent text in the existing consent store; ship without the gate only if they agree it is a schedule (recommended).**
2. Treat it as a third unattended mode, gated like the others (r2).
3. Treat it as a schedule, no gate.

**5. Production secrets during an apply with nobody online (r2 Q7; F36)**
Why it matters: the code check round 2 asked for came back negative; the machine keeps no secrets, and an autostart repository already restarts without them after a reboot.
Example: the 02:00 apply restarts `shop`; no client is connected.
1. **The approver's client seals the needed secrets to the machine for that one job, using the mechanism scheduled backups use; deleted on use or expiry (recommended).**
2. The machine keeps last-start secrets in memory; after a reboot the apply waits (r2).
3. Unattended applies only for repos with no config secrets.
*Differs from r2:* option 2 is new machinery that holds every repo's secrets all the time and fails after a reboot.

**6. Disk and backups for rehearsal copies (new)**
Why it matters: a full pool stops every repository on the machine, and today's schedules would upload every rehearsal copy.
Example: rehearsing a PostgreSQL rebuild on a 400 GB repository with 300 GB free.
1. **Refuse to start below a pool floor and abort at a low-water mark; machine-made copies are skipped by backups except the rollback point; cap copies per repo (recommended).**
2. Preflight only for rebuilds (F19 as ruled).
3. No change.

**7. Unknown hosts during a rehearsal (r2 Q8; F24)**
Why it matters: "data or internet, never both" against "admins will not maintain lists".
Example: a migration downloads a plugin from a host in no list.
1. **F24 as ruled, plus daily limits per repo, "a host reached in rehearsal never widens production", and no unknown hosts for commands the AI runs (recommended).**
2. Unknown hosts only from a step with no data mounted (r2).
3. Unknown hosts wait for a person.
*Differs from r2:* option 2 cannot work without reading encrypted traffic, which the operator ruled out; production can already reach any host.

**8. Kubernetes scope (r2 Q11)**
Why it matters: the product page sells instant forks and rehearsal on clusters.
Example: `shop` runs in a cluster namespace with an outdated image.
1. **Detection and per-repo rehearsal on clusters in the same waves as Docker; tapped apply one wave later; unattended applies out of scope (recommended).**
2. Detection now, rehearsal and apply in a later wave (r2).
3. Docker only.
*Differs from r2:* the enforcement proof exists and the per-repo fork is proven, so rehearsal need not wait.

**9. Which plans get what? (new)**
Why it matters: no ruling exists, and the free tier has no audit log.
Example: a one-person COMMUNITY org wants Sunday-night patching.
1. **Detection, rehearsal and tapped applies on every plan; standing approvals from PROFESSIONAL; compliance export on BUSINESS and ENTERPRISE (recommended).**
2. Everything on every plan.
3. Unattended applies only on ENTERPRISE.

**10. Where does upgrade history live as evidence? (r2 Q10; F27, F4)**
Why it matters: compliance evidence a workload can delete is not evidence.
Example: last month's entries vanish from `shop`'s history file.
1. **The file in the repository is a travelling copy with no authority; the record is the org's existing chained audit log, fed by machine reports with an offline spool (recommended).**
2. Chained entries with heads in the journal and the config (r2).
3. F27 as ruled.
*Differs from r2:* reuses a log that already exists and is already verifiable.

Round 2 questions not in the ten, with my view: Q2 domain ownership (not needed; "earlier holder keeps it", decided inside S2b); Q5 lifetime (agree, worded as 24 h or next window); Q6 rehearsal versus experiment (agree); Q9 "copy" secrets (agree); Q12 coverage order (agree).

---

## F. Still open after round 3

1. Traefik's real precedence between two routers on one host (bench).
2. Egress NetworkPolicy enforcement on the embedded k3s (bench; ingress is proven).
3. What an autostart repository's containers actually do after a reboot with empty env secrets (N1, bench).
4. Whether the member's pass private key lives where a browser tap can use it for signing (B.3 depends on it; `ssh_pass_keys`, `private/account/src/db/config-schema.ts:470-549`, not read end to end).
5. Whether the AI's shell and the repo's containers sit in separable cgroups for egress (B.5).
6. Whether backup storage metering counts deduplicated fork chunks (N2 cost).
