# Fork-based upgrades: reconciliation, round 4 (2026-12-07)

Reconciles 02-review-r1.md and 02-review-r2.md (mine, "r2") with 02-review-r3.md (the challenger, "r3"). Read-only; no repo file was edited and nothing was run live.

Evidence marks: **[V]** = read in code by me this round. **[r2]**, **[r3]** = verified in that round, not re-read. **[I]** = inferred. Paths are relative to `/home/developer/console`; `renet/` means `private/renet/`.

---

## 0. Outcome

- I concede 9 points to the challenger, 3 of them outright refutations of my own claims (F36, the NetworkPolicy gate, "cross-tenant").
- I defend 3 points, each with a correction the challenger's version needs before it works.
- Two points remain a genuine difference of judgement and are marked for the operator (questions 4 and 8).
- One finding is new to both reviews: **every fork and commit needs a repository licence before it is created** (section 2.4). A machine job with no client present has no way to get one today. This touches F1 directly.

---

## 1. Disagreements and cuts: concede or defend

### 1.1 The three refutations

| r3 claim | Verdict | Evidence | Reconciled position |
|---|---|---|---|
| F36's premise is false: the machine keeps no secrets; autostart runs `up()` without them | **Concede.** | Autostart mounts with a keyfile, sets up Docker, runs `UpServices`; no secret is loaded (`renet/cmd/renet/repository_autostart.go:244-273`) **[V]**. Converge: "their env secrets are not known" (`renet/cmd/renet/runtime_commands.go:83`) **[V]**. | F36 as I worded it is withdrawn. Use sealing per job (1.3, row F36). The reboot behaviour is a live defect, N1. |
| NetworkPolicy enforcement on the embedded k3s is proven | **Concede**, with the limit r3 itself states. | "VERIFIED by spike e on stock k3s v1.36.2 ... default-deny blocked a cross-namespace pod curl" (`docs/design/spec/05-k8s-templates-and-fork-hygiene.md:126`) **[V]**. | Ingress is proven. Egress policies were not in the spike; one bench check remains. The gate I put in front of the cluster work is removed. |
| "Cross-tenant" is overstated | **Concede the word, keep the severity.** | No plan puts several orgs on one machine **[r3]**. Two teams of one org can share a machine. | Say "cross-repo and cross-team inside one org". Still High: teams are the access boundary customers are sold, and a fork driven by an AI is a lower-trust repo beside its parent. |

### 1.2 The seven decision disagreements

| # | Topic | r2 | r3 | Verdict and reconciled recommendation |
|---|---|---|---|---|
| 1 | Size of the security plan | S1-S7 as one plan | S1, S2a, S3, S4, S7 now; S5 its own plan; S2b, S6, S9 later; S8 dropped | **Concede**, with two adjustments. (a) S2b runs **report-only** in the now-plan: it costs little and tells us how many customers a later enforcement would touch. (b) "Earlier holder keeps it" needs the first claim **recorded in machine state**; routes are rebuilt from the container list on every tick (`renet/pkg/router/docker.go:205-230`) **[V]**, so without a record the winner changes with start order. That record is the registry r3 says is not needed, in its smallest form. No operator ruling is needed for it. |
| 2 | How the machine checks an approval | Passkey roster signed by the org admin; WebAuthn check in renet | "Approver pass": the admin's unlock presigns an approval credential, as it does SSH passes | **Concede the direction; the mechanism needs three corrections.** See 1.4. |
| 3 | Limit on unattended changes | Version must be named by the signed feed | Same registry and name, same major line, minimum age, rehearsal passed; feed-named only shortens the age | **Concede.** My limit would never fire for customer images or plain maintenance. Add: a tag that does not parse as a version falls back to a tap; a registry tag lister is a new component (none exists, DECISIONS line 10). |
| 4 | Lawyer gate for standing approvals | Third unattended mode, gated like the others | Ask the lawyers; do not assume | **Partly concede.** r3 is right that I extended LG2 by analogy. But r3's own secret design seals production secrets to the machine when an admin signs a rule (r3 B.6), and r3 says "that is the case the lawyer text should cover". So for any repo with config secrets the gate applies on r3's reasoning too. Reconciled: build default-off with its own consent text; ask the lawyers in parallel; no gate assumed for repos without config secrets. **Still differs:** I would not ship any unattended production change before the answer; r3 would if the lawyers call it a schedule. |
| 5 | Production secrets with nobody online | Reuse last-start secrets from memory | Approver's client seals the needed secrets to the machine for one job, with the schedule mechanism | **Concede.** `renet schedule` already seals to a machine key and accepts a blob sealed elsewhere (`renet/cmd/renet/schedule.go:1-9`) **[V]**. See F36 in section 3(c). |
| 6 | Unknown hosts in a rehearsal | Only from a step with no data mounted | F24 as ruled plus caps, "never widens production", none for the AI's shell | **Concede.** Two reasons. A data-less step cannot pre-fetch what a sealed run later asks for over TLS without interception, which is ruled out, so my rule collapses into "wait for a person", which the operator rejected. And the image that would misuse an unknown host in rehearsal will run on production with open egress days later (`renet/pkg/egress/policy.go:253-258`) **[r2]**; the real protections are the minimum age, known-bad lists and digest pinning. The shell/container split r3 needs exists: `rdc repo policy set --egress-shells bound|exempt` (`packages/cli/src/commands/repo-policy.ts:452-456` region) **[r2]**. The residual leak of on-disk secrets must be stated in the docs. |
| 7 | Kubernetes rehearsal timing | Later wave, behind cluster live boxes | Same wave as Docker; tapped apply one wave later | **Concede the gating, keep one reservation.** My gates were wrong: the per-repo kube fork is one renet function and is proven (`renet/cmd/renet/repository_fork_kube.go:175-211`) **[r2]**; the `cluster-job.ts` limit applies to multi-machine cluster verbs, not to it. Reservation: a cluster rehearsal with no data diff proves "the rollout became Ready on a crash-consistent copy", which is weaker than the Docker proof. So: same wave, **as its own plan** so it cannot delay the Docker plan, named "rollout rehearsal", stateless and single-volume repos first, never the basis for a standing approval. **Still differs** only on risk appetite: I would let it slip a wave if S7 or the egress bench check slips; r3 would not. |

### 1.3 The cuts

| Cut proposed by r3 | Verdict | Reconciled |
|---|---|---|
| Replace the approver roster with an approver pass | Concede with corrections | 1.4 |
| Cut the machine signing key and machine roster (F1') | **Concede for the first waves.** A client reads the result over SSH from a host whose key is pinned in the config (`packages/shared/src/config-schema/schemas.ts:199,234`) **[r3]**; approvals bind a recipe hash, not a result. | Results are unsigned files read over the pinned channel. Revisit when a second machine or a compliance export must rely on a machine's statement. F28's "replay on the new machine first" already avoids cross-machine trust. |
| Replace chained history with the account audit log | **Concede**, with three conditions. | (1) Entries carry codes, hashes and subject hashes only, as PLAN-ai-security-fixes-mobile:76 requires; no repo names or diffs in clear. (2) FREE and COMMUNITY have `auditLog: false` **[r3]**, so they have no record: state it and tie standing approvals to plans that have one. (3) Keep my one rule: recipe contents read from the repository are used only when their hash matches an approval. My item "keep `.rediacc/rehearsal` out of containers' reach" is dropped as a requirement; `.rediacc/` holds the Docker data root (`renet/pkg/daemon/setup.go:119-124`) **[r3]** and the file grants nothing. |
| Split S2 | Concede | 1.2 row 1 |
| Drop S8 (keyed digest) | **Concede the HMAC, defend a smaller item.** r3 says only the account server sees the digest. Not quite: redaction stubs with the 8-hex fingerprint are served to agents through `config show` (`packages/cli/src/schema/fingerprint.ts:35-39,69`) **[r2]**, so they reach the model provider and transcripts. | No algorithm change and no `config edit` break. Instead: the fingerprint suffix is stripped from anything sent to a model or to the account server; audit events carry key name and a change counter (r3's wording). Foundation wave, not the now-plan. |
| F24' is unbuildable | Concede | 1.2 row 6 |
| Cut "fetch all shards" (F2) | Concede | Low-value signal; not worth the transfer. |
| S5 as its own plan | Concede | Runs in parallel, starts now, does not block S1-S4. |
| F31' reworded as "24 hours, or the end of the next window if later, at most 7 days" | Accept | Same rule, keeps the operator's number visible. |

### 1.4 The open dependency: can a browser passkey tap sign with the SSH pass key?

**No, not as built.** **[V]**
- A pass certifies "a member's device key, or a job or agent key" (`private/account/src/db/config-schema.ts:526-549`).
- That key is generated **by the CLI on the member's host** and kept as a file: `<config dir>/ssh-pass/<config>/id_ed25519`, mode 0600 (`packages/cli/src/services/account/ssh-pass.ts:1-19`).
- The web console only lists the keys and offers the certificate as a download; its own header says the certificate is "public data that only the device holding the matching private key can use" (`private/account/web/src/components/config/MyMachineAccess.tsx:1-10`). A grep of that file and `web/src/api/ssh-passes.ts` for key generation or private-key handling finds nothing.
- So r3's sentence "the passkey tap stays as the step-up that releases the pass in the browser" describes something that does not exist. There is no browser-held pass key to release.

What the approver-pass idea needs to become real:

1. **A new browser-held approval key per approver.** An Ed25519 key made in the browser, wrapped under the member key that the passkey unlock already opens (the same member key the authority is sealed to, `packages/shared/src/ssh-ca/passes.ts:1-10`), public half registered as a new pass kind `approver`. Medium client work; small renet work (an SSH certificate check plus one Ed25519 signature, both already there).
2. **Enrolment must not trust the server blindly.** The admin's browser presigns "a key ... as the pass server lists it" (`passes.ts:60-68`). A compromised account server can list its own key under a team admin's name, and the next admin unlock signs it. My roster design had the same hole. Fix for either: a new approver key is shown to an org admin once (member name, key fingerprint) and signed only after that confirmation; renewals are automatic. That is one click per new approver device, not a list to maintain.
3. **The sessionless phone tap.** Today an approver without a session approves with a discoverable passkey (`private/account/src/services/fix-approval.service.ts:1-18`) **[r2]**. That flow has no unlocked member key, so it cannot use the wrapped approval key unless the passkey provides a PRF secret on that device. Needs a bench check on the supported phones; if it fails, phone approvals need a signed-in session.

r3's fallback ("tapped applies run in the approver's own session, where the machine sees that member's pass") does not work as stated: every member's pass carries the same class principal `rediacc-member` (`packages/shared/src/ssh-ca/certificate.ts:39-43`) **[V]**, so the machine cannot tell a team admin from any member.

Reconciled recommendation: approver pass with corrections 1-3. Team membership stays a server-side check (r3 is right that renet knows no teams). What the machine verifies cryptographically: "an approver this org's admin enrolled approved exactly this recipe for this repository, before this time". Keep the serial and not-after on the policy object.

---

## 2. Code questions settled

### 2.1 Backups: which finding holds

**r3's N2 holds. The "scheduled backups skip forks" finding is stale.** **[V]**

- `backup snapshot` selects repositories in `selectSnapshotRepos`: the explicit `--repo` list if given, otherwise `chunkstore.EnumerateRepoGUIDs`, minus `--exclude-repo` (`renet/cmd/renet/backup_snapshot.go:285-312`).
- `EnumerateRepoGUIDs` returns every regular file with a GUID name in `<datastore>/repositories/`; no fork or immutable test (`renet/pkg/chunkstore/repos.go:11-27`).
- The fork-skipping function `resolveLocalBackupRepoGUIDs(datastore, includeForks)` still exists (`renet/cmd/renet/backup_license.go:76-101`), but its only two callers pass `true`: the churn probe (`backup_churn_probe.go:109`) and restore (`backup_restore.go:790`). The snapshot path never calls it. The comments that say a fork is skipped "from the moment of creation" (`renet/cmd/renet/repository_fork.go:324-328,514-517`) describe behaviour that no longer exists.
- After selection, a licence filter drops repositories whose licence check fails (`backup_snapshot.go:568,1260-1283`).

| Case | What is uploaded |
|---|---|
| Scheduled unit, strategy with no include list | No `--repo` on the command line (`packages/cli/src/services/backup/backup-schedule-targets.ts:61-63,283`), so **everything on the datastore**: grands, forks, commits and machine-made images, each subject to the licence filter. |
| Scheduled unit, include `name` | "every tag of the family (the grand and its forks)" as the config knows them (`backup-schedule-targets.ts:10-13`). Images not in the config (machine-made) are left out. |
| Scheduled unit, include `name:tag` | Exactly that image. |
| Manual run of the same verb | Same rules: explicit list or everything. |
| Commits | A commit is an image in the same directory (`renet/cmd/renet/repository_commit.go:92-94`), so it is selected like any fork. |

Consequence for the program: with the default strategy every B, experiment fork, R, P and per-step commit is uploaded, and each holds the repository's on-disk secrets. A "do not back up" mark honoured by the selector is foundation work.

### 2.2 CRIU

**Confirmed.** **[V]** Dumps are written inside the repository at `<mount>/.rediacc/checkpoint/<name>/data` (`renet/cmd/renet/checkpoint_commands.go:225-229`). `repo fork --checkpoint` makes one on the source and then clones (`renet/cmd/renet/repository_fork.go:71,425-445`); the clone is the whole image, so the fork and any backup carry it. That a dump holds process environment, env secrets included, is how CRIU works **[I]**; not inspected. Rule for the program: rehearsal forks are made without `--checkpoint`, and any existing `.rediacc/checkpoint` is removed from the fork before first start.

### 2.3 GPU

**Confirmed.** **[V]** A grant is a root-owned file per network id, `/etc/rediacc/grants/net-<N>.json`, that names the repository mount it belongs to, "so a network id that is later reused by another repository never inherits it"; an exclusive grant refuses a second holder (`renet/pkg/dockergrant/grant.go:8-26`). A container asking for an ungranted device is refused (`renet/pkg/dockerpolicy/devices.go:110-121`). The fork flag text says the fork's grant "takes the parent's limits and RAM volume" (`repository_fork.go:69`); devices are not mentioned, so a fork has none **[I]**. A GPU repository's rehearsal fails for a reason unrelated to the upgrade. r3's rule stands: exclusive grant means "not rehearsable beside production"; a shared grant is lent to the rehearsal fork by the job and withdrawn at discard.

### 2.4 New: forks and commits need a licence before creation

**[V]** Both verbs check a repository licence for the new GUID before creating it: `license.ValidateInstalledRepoLicenseForCreate` at `renet/cmd/renet/repository_fork.go:190-193` and `renet/cmd/renet/repository_commit.go:87-90` ("commit repo doesn't exist yet"). The licence is installed on the machine beforehand by a client. A detached rehearsal that makes B, forks, R, P and step commits needs a licence for each new GUID with nobody online **[I]**. Fork licences last 7 days **[r3]**. Neither review covered this. It needs a ruling in planning: either the client pre-issues a batch of licences when it starts or approves a job, or the machine may create a bounded number of short-lived "machine job" images under the parent's licence. Air-gapped installs make the first option awkward.

### 2.5 Disk floor

**Confirmed by absence.** **[V]** A grep of `repository_fork.go` and `repository_commit.go` for free-space, statfs or headroom checks finds none. r3's N3 stands.

---

## 3. The reconciled package

### (a) Security plan to ship now

| Order | Item | One line |
|---|---|---|
| 1 | **S1** merge path confinement | Every merge read, write and delete resolves beneath the result mount with no symlink traversal; `--base` validated as a GUID. |
| 2 | **S3** egress seal | Restricting modes limit loopback to the repo's own range and resolver; a failed policy seed aborts the fork; no stored policy on a fork means `registry`, not `open`. |
| 3 | **S2a** route hardening | Prefix middlewares and TLS options with the daemon id; clamp label priority below the maintenance overlay; entry points limited to the web pair and the repo's own ports; a fork's label routers limited to its own name space; fork status read from state. |
| 4 | **S2b-report** | Record the first repo to claim each host in machine state; log every later conflicting claim. No enforcement yet. |
| 5 | **S4** merge database refusal | Wire the existing guard as a hard refusal; detect by container-side path and file header; keep the pre-merge backup; preserve mode and owner. |
| 6 | **S7** namespace-scoped cluster credential | The Rediaccfile gets a credential bound to its own namespace; cluster-scoped kinds need a grant in the existing grant store. |
| 7 | **N1** autostart without secrets | Decide and implement one of: sealed secrets for autostart repositories, or a clear "needs a client after reboot" state with a finding. Until then, document it. |
| parallel | **S5** signed update manifest | Its own plan, two-release rollout, starts now. |
| parallel | **S6** docs corrections | Four pages, 13 locales. Not blocking. |

### (b) Foundation wave

**Docker**
1. Named-volume coverage in `repo diff`; content hash and binary flag on diff entries (F15).
2. Data-path classifier from container mounts; diff and merge agree on skipped names at every depth.
3. Maintenance state that closes HTTP, TCP and UDP entry points and survives container start; no self-thaw while an apply journal is open.
4. Platform scheduler parking for forks and for production during an apply; role and fork status from the state mirror.
5. S2b enforcement (first recorded holder keeps the host); an admin verb to move a host.
6. Grand-repo egress restriction for the apply window (F22).
7. Pool floor before every machine-made fork or commit, low-water abort during a run, cap on rehearsal images per repo (N3).
8. "Do not back up" mark honoured by the backup selector; keep-until mark honoured by gc; gc collects machine-made images past it (N2, S9, F29 rule 7).
9. Licences for machine-made images (2.4).
10. Rehearsal forks made without CRIU dumps; checkpoint capabilities dropped (N4). GPU rule (2.3).
11. Admin-signed policy object reaching renet, with serial and not-after (with PLAN-cli-approval-tap AP13); the approver pass kind with confirmed enrolment.
12. Detection feed plumbing fixed before reuse: one origin, one pointer format, a signed date and maximum age, the on-prem and offline-bundle paths actually working.
13. Fingerprint suffix stripped from anything sent to a model or the account server.
14. Per-job secret sealing for applies, using the schedule mechanism.
15. One result format, runtime-neutral, emitting codes, not English; machine reports to the account audit log with an offline spool.
16. Secrets tab, write-only display rule, per-key fork policy (F16).
17. Fix-flow wiring owned by the program (composeFixPrompt, `fix` context, the missing fix-approval route).

**Cluster**
1. Image inventory from pod image ids.
2. Fork role from state, not from the fork's own folder.
3. CronJob suspension and worker scale-down in fork namespaces.
4. Egress-deny NetworkPolicy for fork namespaces, with one bench proof.
5. The shared result format gains a cluster producer.

### (c) Amended rulings, final wording

- **F1'** A rehearsal is one renet verb run as a detached machine job from a declarative change description. It needs no browser, executor or model; scheduled and air-gapped runs are identical. Its result is a file on the machine, read by clients over the pinned SSH channel and reported to the org's audit log.
- **F1a** An experiment is the AI working interactively on a throwaway fork to find the change description. It is an ordinary chat session: started by a person's click, run in the executor, on the member's provider, counted against the org's executor budget. Long steps are detached jobs; job completion posts a deterministic message with no model call.
- **F2** add: the feed carries a signed date; a machine whose data is older than the admin's limit shows "detection data stale" instead of "no findings". Feed keys are per purpose.
- **F3** add: during the stop all entry points stay closed and schedulers stay parked until health passes; health runs over loopback.
- **F6'** add: the admin-signed object carries a serial and a not-after date; renet never lowers the serial, never resets it on a missing state file, and refuses unattended applies when its copy has expired. Every setting that loosens lives in this object.
- **F8'** Rehearsal forks get no config secrets; placeholders when the app will not start; an admin may set a test value per key. "Copy" exists only in a person's work session opened by the repo owner with step-up, never in a rehearsal, an experiment or any fork an AI session can reach.
- **F9'** A production apply runs with nobody present only under a standing approval: a rule signed by an org admin that names the repos or teams, the window and the maximum pause. Allowed change: the image reference of an existing service changes tag or digest only, same registry and repository name, same major line by parsed version, image at least the admin's minimum age old, rehearsal passed. A version named by the signed feed may shorten the age. A tag that does not parse as a version needs a tap. No model runs at apply time. The setting is off by default and has its own consent text.
- **F10'** Program-only isolation work ships in the foundation wave. Defects that affect customers today ship ahead as the security plan in (a).
- **F11** reword: values never reach the account server; they pass through the org's executor in memory. Audit events carry the key name and a change counter.
- **F12'** Repo secret values are not shown after set in any Rediacc surface. This is a display and audit rule; a member who can open the config holds the plaintext in their own client.
- **F17' (S-D)** A work session on a copy that will become production may receive production secrets and reach hosts the approver lists for that run, by a per-run tap, time-limited and logged. Without it, licence-bound work goes to S-H.
- **F19'** A signed-playbook rebuild runs under a standing approval only when the rule names the rebuild class and the playbook has a recorded live proof for that engine and version pair. Default: a tap.
- **F24''** As ruled, plus: daily limits per repository on rehearsals, distinct unknown hosts and request bytes; a host reached in rehearsal never widens what production may reach; commands the AI runs get no unknown hosts. The docs state that on-disk secrets in a fork can leak within those limits.
- **F27''** The file inside the repository is a travelling copy with no authority. The record is the org's audit log, fed by machine reports. Recipe contents read from the repository are used only when their hash matches an approval.
- **F28'** An approval is a signature by the approver's enrolled approval key over (org, repository GUID, recipe hash, summary hash, not-after), carried with that key's admin-signed certificate. renet verifies both. The account server only transports it. Single use.
- **F29 (7)** Machine-made images carry a keep-until mark and a do-not-back-up mark in the state mirror; gc honours the first and collects them after it; the backup selector honours the second, except the rollback point if the admin asks.
- **F31'** 24 hours, or the end of the next allowed window if that is later, at most 7 days. Ends early on failure, changed starting point, use or revocation.
- **F32** phased: OS packages and end-of-life first; RHEL family second; language packages third, report-only, in a sandbox.
- **F33'** Daily detection. Rehearsals on demand, or automatic for changes a standing approval covers. Experiments on demand only. Applies only in the window.
- **F35'** Approver: a team admin of the repo's team, or an org owner or admin, holding an approval key an org admin confirmed at enrolment. Team membership is checked by the server.
- **F36** For a tapped apply the approver's client seals the secrets that job needs to the machine's schedule key; they are deleted on use or expiry. For a standing approval they are sealed when the admin signs the rule and re-sealed when a secret rotates.
- **New F37** Rehearsal forks and machine-made commits never carry CRIU dumps. A repository with an exclusive device grant is not rehearsed beside production.
- **New F38** Machine jobs refuse to start below a pool floor and abort at a low-water mark.
- **D3** add: step commits follow the keep-until mark, not R16's "newest 5".

### (d) Kubernetes waves

| Wave | Content | Depends on |
|---|---|---|
| Security plan | S7 | none |
| Foundation | Inventory; role from state; CronJob suspension; egress-deny policy with bench proof | S7 |
| Rehearsal wave, own plan | Rollout rehearsal: fork the namespace, apply the image change, wait for rollout, compare readiness and restarts with a control fork, discard. Stateless and single-volume repos first. Not a basis for standing approvals. | Foundation |
| Apply wave | Tapped apply only: snapshot each volume, patch the image, wait for rollout, restore on failure. Needs scale-to-zero stop and a snapshot-set restore verb. | CSI box V1 |
| Later | Per-volume data diff; canary as a strategy for stateless services | open cluster boxes |
| Out of scope | Unattended applies on clusters; merge on cluster repos; whole-cluster rehearse as an upgrade base | |

### (e) Record corrections, merged

Corrections 1-23 of r2 section 4 stand, with these changes and additions:

| # | Change |
|---|---|
| r2 #5 | Reword "any repo can claim any host" as cross-repo and cross-team inside one org; no multi-org machines are planned. Tier-1 already drops custom domains for forks (`renet/pkg/router/routes.go:242,282`). |
| r2 #17 | Keep "no signed result exists"; drop the implication that one is required for the first waves. |
| 24 | DECISIONS line 14 and consult 9.4: there is no browser-held pass key; member pass keys are CLI files (`packages/cli/src/services/account/ssh-pass.ts:1-19`). |
| 25 | Consult finding 10 and open question 6: settled. Env secrets are not kept on the machine; autostart starts without them (`repository_autostart.go:244-273`; `runtime_commands.go:83`). |
| 26 | Any note that scheduled backups skip forks is stale: the skipping function has no caller that asks for it (`backup_license.go:76-101`; callers at `backup_churn_probe.go:109`, `backup_restore.go:790`); the comments at `repository_fork.go:324-328,514-517` are wrong. |
| 27 | Consult 8.2 "whether containers can write under `.rediacc`: not verified" is settled: they can; the Docker data root lives there. |
| 28 | My r2 open item "whether k3s enforces NetworkPolicy" is settled for ingress by spike e (`docs/design/spec/05-k8s-templates-and-fork-hygiene.md:126`). |
| 29 | F1 "air-gapped identical, no browser": forks and commits need a licence installed before creation (`repository_fork.go:190-193`, `repository_commit.go:87-90`). Not yet addressed by any ruling. |
| 30 | F8 "forks get none": CRIU dumps inside the repository carry process memory into forks and backups (`checkpoint_commands.go:225-229`). |
| 31 | No free-space check exists before a fork or commit (r3 N3). |
| 32 | No ruling covers plan tiers, failure alerts for unattended applies, or the change-case chat states (r3 C.3, C.6, C.8). |

### (f) The final 10 operator questions

Recommended option first. "Reviewers differ" marks the two places where we still disagree.

**1. Ship a small security plan ahead of the program? (amends F10)**
Why it matters: these defects affect customers who never fork or upgrade; F10 was ruled before they were known.
Example: a merge can write outside the repository; a "sealed" copy can still look up internet names; on a cluster every repo holds the admin credential; a repo restarted by a reboot comes up without its secrets.
1. **Yes: S1, S3, S2a, S2b as report-only, S4, S7 and N1 now; S5 as its own plan in parallel; docs fixes alongside (recommended by both).**
2. Only S1, S3 and S7 now.
3. Keep F10: everything with the program.

**2. What does "applies with nobody present" mean? (F9, F19)**
Why it matters: existing rulings say every production change waits for a team admin; "AI alone" as worded breaks that and lets any member's request change production.
Example: `redis:7.2.4` to `7.2.5` on `shop`, rehearsal passed, Sunday 02:00, nobody online.
1. **Standing approval: an org admin signs a rule once (which repos, same image name, same major line, minimum image age, window, max pause). The machine applies under it; no model runs. Database rebuilds need a tap unless the rule names them (recommended by both).**
2. As 1, signed by a team admin for their team.
3. F9 as ruled.
4. Every apply needs a tap.

**3. How does the machine know an approval is real? (F28, F35, F6)**
Why it matters: today the account server checks the tap and tells the machine; a compromised server could say "approved" with no tap.
Example: a team admin taps to approve the GitLab upgrade.
1. **Approval key: each approver's browser holds a signing key unlocked by their passkey; an org admin confirms each new approver key once; after that the admin's normal unlock renews it automatically; the machine checks the signature (recommended by both, after correction).**
2. Only org admins approve production changes.
3. The machine trusts the account server.
Note: approving from a phone with no signed-in session may not work with option 1; that needs a device test.

**4. Does a standing approval need the lawyers before customers can switch it on? (reviewers differ)**
Why it matters: it decides whether the program's main promise waits on an open legal review.
Example: the existing gate covers modes that hand a key to an agent. A standing approval runs a fixed script on a schedule, but for a repo with secrets it also keeps those secrets sealed on the machine.
1. **Build it off by default with its own consent text; ask the lawyers now; nothing unattended ships to customers before their answer (recommended by me).**
2. As 1, but ship without the gate if the lawyers call it a schedule, and for repos with no stored secrets ship regardless (recommended by the challenger).
3. Treat it as a schedule; no review.

**5. Production secrets during an apply with nobody online (new F36)**
Why it matters: restarting production needs its secrets, and the machine keeps none; this was unknown when F9 was ruled.
Example: the 02:00 apply restarts `shop`; no client is connected.
1. **The approver's client seals the secrets that one job needs to the machine, the way scheduled backups already seal a password; deleted on use or expiry. For a standing rule they are sealed when the admin signs it (recommended by both).**
2. Unattended applies only for repos with no stored secrets.
3. Require the org owner's machine-key opt-in.

**6. Disk, backups and licences for rehearsal copies (new)**
Why it matters: a full pool stops every repository on the machine; today's default backup schedule would upload every rehearsal copy with its secrets; and every copy needs a licence that only a connected client can fetch.
Example: rehearsing a PostgreSQL rebuild on a 400 GB repository with 300 GB free, at night, air-gapped.
1. **Refuse to start below a pool floor; abort at a low-water mark; machine-made copies are skipped by backups except the rollback point; a cap on copies per repo; machine jobs may create a bounded number of short-lived copies under the parent's licence (recommended).**
2. As 1, but the client pre-issues licences when a job is started or approved.
3. No change.

**7. Unknown hosts during a rehearsal (F24)**
Why it matters: "data or internet, never both" against "admins will not maintain lists"; a password is smaller than any upload allowance.
Example: a migration on the copy of `shop` downloads a plugin from a host in no list.
1. **F24 as ruled, plus daily limits per repo, "a host reached in rehearsal never widens production", no unknown hosts for commands the AI runs, and the remaining leak stated in the docs (recommended by both).**
2. Unknown hosts always wait for a person.
3. F24 as ruled, unchanged.

**8. Kubernetes scope (reviewers differ on timing)**
Why it matters: the product page sells instant forks and rehearsal on clusters, but a cluster rehearsal can only check that the new version starts, not what it changed in the data.
Example: `shop` runs in a cluster namespace with an outdated image.
1. **Detection in the foundation wave; a "rollout rehearsal" for cluster repos in the same wave as Docker rehearsal, as its own plan; tapped apply one wave later; unattended applies out of scope (recommended by both).**
   - Challenger: it must not slip behind Docker.
   - Me: let it slip one wave if the cluster credential fix or the network test slips; do not let it hold the Docker plan.
2. Detection now; rehearsal and apply in a later wave.
3. Docker only.

**9. Which plans get what? (new)**
Why it matters: no ruling exists, and FREE and COMMUNITY have no audit log, which is the record of unattended changes.
Example: a one-person COMMUNITY org wants Sunday-night patching.
1. **Detection, rehearsal and tapped applies on every plan; standing approvals from PROFESSIONAL; compliance export on BUSINESS and ENTERPRISE (recommended).**
2. Everything on every plan.
3. Unattended applies only on ENTERPRISE.

**10. Where does upgrade history live as evidence, and how long is an approval valid? (F27, F4, F31)**
Why it matters: evidence a workload can delete is not evidence; and a fixed 24 hours kills any approval given more than a day before the window.
Example: last month's entries vanish from `shop`'s history file; a team admin approves on Monday for a Sunday window.
1. **The file in the repository travels as a copy with no authority; the record is the org's existing chained audit log. Approvals last 24 hours, or to the end of the next window if later, at most 7 days (recommended by both).**
2. History as ruled (F27); approvals fixed at 24 hours (F31).
3. History only in the audit log; nothing travels with the repository.

Settled without a question (both reviewers agree): rehearsal versus experiment (F1', F1a); "copy" secrets and work sessions (F8', F17'); coverage order (F32); host ownership rule (first recorded holder).

---

## 4. Needs a bench or live test before planning

| # | Test | Decides |
|---|---|---|
| 1 | Traefik's real precedence: two routers on one host; a label priority against the maintenance overlay; a TCP router on a shared entry point | S2a clamp value, S2b rule |
| 2 | A fork under egress `none` on an Ubuntu-default host: name lookup and host listeners | S3 scope |
| 3 | Three-way merge with a symlinked directory component (lead confirmed in code) | S1 control test |
| 4 | Reboot of a machine with an autostart repository that uses env secrets: what the containers do | N1 severity, F36 |
| 5 | A kube repo's lifecycle function reading another namespace's Secret | S7 control test |
| 6 | Egress-deny NetworkPolicy on the embedded k3s, including same-node host traffic | Cluster rehearsal seal |
| 7 | Passkey PRF on the supported phones and browsers; unlock of a wrapped approval key without a session | Question 3, phone approvals |
| 8 | Shell and container egress separation with `--egress-shells bound` | F24'' "none for the AI's commands" |
| 9 | `repo commit` on a running grand repository; time for checkout plus swap plus start | F3 pause floor |
| 10 | Default backup schedule on a machine with forks and commits: what is uploaded, what is metered | N2 cost, do-not-back-up mark |
| 11 | Fork and commit creation with no client connected and no pre-installed licence | 2.4, air-gapped rehearsal |
| 12 | Share of the shipped templates that start and pass health with empty or placeholder secrets | F8' default |
| 13 | One real CLI update per channel from an unsigned to a signed manifest | S5 rollout |
| 14 | Whether pull, migrate and restore keep the repository GUID | F28' binding |
