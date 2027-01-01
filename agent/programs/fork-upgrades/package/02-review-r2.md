# Fork-based upgrades: independent review, round 2 (2026-12-07)

Follows 02-review-r1.md. Read-only; no repo file was edited and nothing was run live.

Evidence marks: **[V]** = read in code by me in this round. **[V1]** = read by a round-1 sub-agent at the cited lines, not re-read by me. **[I]** = inferred. Paths are relative to `/home/developer/console`; `renet/` means `private/renet/`.

Defect entries carry id, file:line and the fix only. Trigger detail is left out on purpose (small-model-ai L2 a).

---

## 0. What changed since round 1

1. **The Tier-2 route defect is cross-tenant, confirmed.** There is no ownership check of any kind on the hosts, entry points or priorities a repo's labels may claim. It is not a fork-to-parent problem; forks are one case of it.
2. **The `config show --reveal` correction is confirmed** with file:line (section 4, item 10).
3. **New cluster finding, confirmed in code:** every kube repo's Rediaccfile, including a fork's, is handed the k3s admin kubeconfig. On clusters a fork is therefore not isolated from its parent at all.
4. A less invasive answer exists for "production secrets with nobody online" than round 1 offered (section 2, F36); it needs one code check.
5. Round 1 questions Q1 and Q2 are merged; a new question on domain ownership is added because fix S2 cannot be built without that ruling.

---

## 1. Live-defect triage: a security plan that can ship now

Order is by blast radius of the defect, then by how cheap the fix is. "Control" = the same test must fail on today's code. "vm:check" = needs the renet VM check tier; "live proof" = needs a bench machine or a real release.

### 1.1 Confirmations asked for

**Tier-2 routes, ownership checks: none exist. [V]**
- `renet/pkg/router/routes.go:477-598` (`GenerateTier2Routes`): reads `info.Labels` and `info.ServiceIP` only. No read of fork state, repo name, registered domains or the port allocations.
- Rule copied as written: `renet/pkg/router/labels.go:260-261` (HTTP), `:383-384` (TCP).
- Entry points copied as written: `labels.go:264-275` (HTTP), `:387-398` (TCP). A label router may attach to any entry point on the machine, including another repo's allocated `tcp-<port>` entry point (`routes.go:375-377` shows the naming) and the shared web entry points.
- Priority copied unclamped: `labels.go:296-302` (HTTP), `:407-413` (TCP).
- Routers and services are prefixed with the daemon id (`routes.go:511,529`); **middlewares and TLS options are not** (`routes.go:536-545`), and they merge into one global map (`routes.go:604-612`).
- Call site applies Tier-2 to any running container with `traefik.enable=true` (`renet/pkg/router/docker.go:218-222`).
- A grep of `renet/pkg/router/*.go` for owner, claim, conflict, duplicate, allowed-domain finds nothing related to hosts. `renet/pkg/compose/wrapper.go:782-797` extracts label hosts for display only.
- Compose validation only warns on system labels (`renet/pkg/compose/validate.go:141-147`); it has no rule on `traefik.*` labels.
- UDP: label-driven UDP routers are not parsed (`labels.go` has TCP and HTTP parsers only); UDP exposure is by `rediacc.udp_ports` with renet-allocated ports (`labels.go:216-228`), so UDP has no label hijack path **[V]**.
- Freeze/maintenance overlay: built only for routers the frozen repo owns (`renet/pkg/proxy/freeze.go:267-271`, `repoRouterOwned`) at fixed `FreezePriority = 1 << 30` (`freeze.go:49-52`), on the stated assumption "Generated routers take Traefik's default". A label priority above that value, from the same repo or from any other repo claiming the same host, outranks the overlay. The overlay reads `routes["http"]` only (`freeze.go:261-262`), so a TCP router is never covered.

**Three-way merge and symlinks:** lead confirmed; fix below (S1).

### 1.2 Ordered fix list

| # | Ids | Files | Fix (one line) | Test and control | Check tier | Blast radius of the fix |
|---|---|---|---|---|---|---|
| **S1** | C14, C15 | `renet/pkg/repomerge/merge.go:98-118,150,165,180-184`; `renet/cmd/renet/repository_merge_threeway.go:31,75-78`; `renet/cmd/renet/repository_merge.go:98-103` | Every read, write, mkdir and delete resolves beneath the result mount with no symlink traversal (`os.Root` / `openat2` RESOLVE_BENEATH); a symlinked path component is a conflict; `--base` validated as a repo GUID like target and source. | Unit: a tree whose target path has a symlinked directory component pointing outside the mount; assert refusal and that the outside directory is byte-identical. Control: on today's code the outside directory changes. Second case for delete. Third: `--base` with a path separator is rejected. | Unit + vm:check (real mounts, root). No live proof. | Low. Merges of trees with symlinked directories now report conflicts where they silently skipped or followed. |
| **S2** | C1, C16, C25 (part) | `renet/pkg/router/routes.go:477-612`; `labels.go:260-302,383-413`; `docker.go:205-230`; `renet/pkg/proxy/freeze.go:49-52,261-271`; `renet/pkg/compose/validate.go:141-147` | One ownership rule applied at route generation: a label router's hosts must be under the repo's own name space or in that repo's registered custom domains; a fork is limited to its fork name space; entry points limited to the shared web pair and the repo's own allocated ports; priority clamped below `FreezePriority`; middlewares and TLS options prefixed with the daemon id; `rediacc.service_ip` must be inside the repo's own range; fork status and ownership read from renet's state mirror, not from labels. Non-conforming routers are dropped with a recorded reason, never rewritten silently. | Table-driven unit tests on `GenerateTier2Routes` + merge: two repos, (a) second claims first's host, (b) catch-all rule, (c) foreign entry point, (d) priority above the overlay, (e) same-named middleware, (f) backend address outside the range. Assert each is dropped and the first repo's routes are unchanged. Control: all six pass through on today's code. Freeze test: overlay still wins for a repo with a label priority. | Unit + vm:check + **live proof** on a bench machine (Traefik's real precedence, and that existing custom-domain repos still serve). | **High.** Label routing with custom domains is a documented feature in use. Needs an ownership source before enforcement (question Q2) and a report-only release first: one release logs what would be dropped, the next enforces. |
| **S3** | C12, C22 | `renet/pkg/egress/rules.go:121-132`; `apply.go:162-173,197-244`; `policy.go:35-40,171,228,253-258`; `renet/pkg/ebpf/socket_isolation.c:144`; `renet/cmd/renet/repository_fork.go:545-548` | In restricting modes, loopback is limited to the repo's own range and its own resolver; the host stub resolver is reachable only when the mode allows DNS; traffic to host-local addresses is matched as egress; a failed policy seed aborts the fork; a fork with no stored policy resolves to `registry`, not `open`; chain is installed before the first container can start. | vm:check: a fork under `none` (a) cannot resolve a public name, (b) cannot connect to a host listener on the machine's own address, (c) can still reach its own services. A fork whose seed write is made to fail does not start. Control: (a), (b) succeed today and the fork starts open. Regression: `registry` mode still pulls and resolves. | vm:check; live proof on one Ubuntu-default host (stub resolver present). | Medium. Anything in a fork that relied on reaching a host service through loopback stops. Localhost health checks use the eBPF bind rewrite and must be in the regression set. |
| **S4** | C2, C3 | `renet/pkg/repository/merge_plan.go:88-130`; `renet/cmd/renet/repository_merge.go:87-190,212`; `repository_merge_threeway.go:75-78`; `renet/pkg/repomerge/merge.go:47-118,180-184` | Wire `PlanMerge` into the merge path as a hard refusal (no override) when either side holds a database or unknown binary store; detect by container-side destination and file header, not host directory name; keep the pre-merge backup for a retention period instead of deleting it; preserve mode and owner on written files. | Unit: trees with (a) a PostgreSQL data directory under an arbitrary host directory name, (b) a SQLite file with no extension; assert refusal. Control: today both merge. Unit: mode/owner of a merged file is preserved. vm:check: backup image exists after a successful merge. | Unit + vm:check. | Low. `repo merge --resolve` on repos with data stores is refused; that is the point. |
| **S5** | C8 | `packages/cli/src/services/update/updater.ts:33-42,84-92,357-361,460-477`; release pipeline; `packages/shared/src/config/well-known.generated.ts` | Manifest carries a detached signature verified against a key pinned in the binary; binary hash is trusted only from a verified manifest; redirects may not leave https and are hop-limited; the `account.releasesUrl` override changes where bytes come from, never which key is trusted. | Unit: a manifest and binary that agree on SHA-256 but lack a valid signature are refused. Control: accepted today. Unit: https-to-http redirect refused. | Unit + **live proof**: one real update per channel from the last unsigned version to the first signed one, and one refused tampered update. | **High** (every install). A bad release here stops updates. Stage it: release N verifies if a signature is present, release N+1 requires it. Old clients gain nothing until they update once. |
| **S6** | C11 | `packages/www/src/content/docs/en/risk-free-upgrades.md:52-69`; `security-advisories-fixes.md:15,40-42,51-56`; `tutorial-forking.mdx:83`; `ai-agents-safety-secrets.md:62`; translations | Remove or qualify each sentence the code contradicts; mark the fix-flow page as "planned" where the machinery has no caller. | Docs gates. No control needed. | None. | Low. Public claims become weaker; that is honest. |
| **S7** | C27 (new) | `renet/cmd/renet/reporuntime_dispatch.go:457-501`; `renet/pkg/reporuntime/kube.go:657-683,700-731`; `renet/pkg/kube/manifest.go:27-49,296-310` | Hand the lifecycle a kubeconfig for a service account bound to the repo's own namespace; cluster-scoped kinds go only through `renet kube apply` against an allow-list, with an audited grant for repos that install operators. | Suite 15 addition: a repo's lifecycle function cannot read a Secret in another repo's namespace. Control: it can today. Regression: the repo's own apply and status still work. | vm:check + live proof (suite 15 on a bench cluster). | Medium to High. Rediaccfiles that create CRDs, cluster roles or objects in other namespaces stop working until granted. |
| **S8** | C21 | `packages/cli/src/schema/fingerprint.ts:35-39,69`; `packages/cli/src/commands/repo-secret.ts:145-152`; `packages/cli/src/commands/config/edit.ts:74-79` | Stub and digest become an HMAC under a key derived from the config key, so they are comparable for the holder and useless to anyone else. | Unit: two configs with the same secret value produce different stubs; the `config edit` round trip of an untouched stub still restores the value. Control: stubs are equal today. | Unit. | Medium: `config edit` round-trips by stub comparison; existing dumped files stop matching once. |
| **S9** | C10 | `packages/cli/src/commands/repo-maintenance.ts:31-56,184-188`; `renet/cmd/renet/repository_gc.go:126-165` | A keep-until mark in the state mirror that gc honours; `repo fork --immutable` sets a default; renet re-checks it. | Unit + vm:check: an immutable fork inside its keep period is not a candidate. Control: it is today. | vm:check. | Low. |

Not in the now-plan (foundation wave or program): C4 freeze semantics, C5/C6/C17/C18 fix-flow wiring, C7/C19/C20 models distribution, C9 reveal exclusion, C13 grand egress, C23 diff/merge skip mismatch, C24 role source (the route part moves into S2), C25 TCP maintenance, C26.

### 1.3 Which items justify revisiting F10

F10 was ruled when the known defect was "a fork can claim its parent's domain". Three facts are new since then:

| New fact | Items | Why it is outside the program's scope |
|---|---|---|
| One tenant's repo can affect another tenant's routing, on Docker machines, with no fork involved | S2 | Exists for every shared machine today, whether or not anyone forks or upgrades. |
| A repo can affect the host through merge, and a "sealed" fork is not sealed | S1, S3 | Same. S3 also falsifies a public safety claim (egress `none`). |
| On clusters every repo holds cluster-admin | S7 | Same; and it voids fork isolation on clusters. |

S4 (data corruption) and S5 (supply chain root) were known in round 1 and stand on their own. S6 is text.

Recommended amendment: **F10' "The fork-isolation work that only the program needs (scheduler parking, egress none after pull, rehearsal routes private) ships with the program's foundation wave. Defects that affect customers today (S1-S7) ship ahead of it as one small security plan."** S8 and S9 may ride either.

---

## 2. A corrected ruling set

Each block gives the amended wording. Unlisted rulings stand as written.

### 2.1 "AI alone" (F9, F19) against PLAN:75, :95, :128, :157, TAP D3, LG2

**F9'** *Unattended production apply.* A production apply runs with no person present only under a **standing approval**: a rule signed by an org admin (F6 path) that names the repos or teams, the change class, the time window and the maximum pause. The machine applies under that rule; no model runs at apply time. Without a matching standing approval every apply needs an approver's tap (F35).
- Change class allowed by a standing approval: the image reference of an existing service changes **tag or digest only** (same registry, same repository name, YAML-parsed), to a version the signed detection feed or signed template catalogue names as the fix, within the **same major line**, published at least the admin's minimum age ago (default on; the admin may sign a shorter age for flaws on the exploited list). Migration commands only from an unchanged Rediaccfile hook or the signed catalogue.
- The standing-approval setting is a new unattended mode: its consent text is versioned, and it stays off on every install until that text version carries the lawyer review marks (same gate as LG1/LG2).
- Who asked for the rehearsal does not matter; the rule, not the requester, authorises the apply.

**F19'** A signed-playbook rebuild (S-A) may run under a standing approval only when the admin's rule names the rebuild class explicitly, and only after that playbook has a recorded live proof for the engine and version pair. Default: rebuilds need an approver's tap.

Effect on existing rulings: PLAN:75/95 gain one exception ("a change covered by an org-admin-signed standing approval"), PLAN:149's "standing allowance" scope is the hook. TAP D3 is unaffected because no AI-proposed command runs: the machine replays a recipe. R14: P is the recovery point; amend R14's "AI-made" to "AI-made or machine-made".

### 2.2 Where the AI loop runs and who pays (F1, F33 against R48, R53, R54)

**F1'** A **rehearsal** is one renet verb run as a detached machine job from a declarative change description (image references, optional catalogue commands). It needs no browser, no executor and no model; scheduled and air-gapped runs are identical. Its result is signed by the machine's signing key (new), listed in an org-admin-signed machine roster (new).

**F1a (new)** An **experiment** is the AI working interactively on a throwaway fork to find the change description. It is an ordinary chat session: it starts after a person's click (PLAN:31), runs in the executor (R48 stands), on the member's provider, and counts against the org's executor budget (R53, R54). On free orgs it is available through the CLI, which has no daily limit (R55). Each long step is a detached job so the session can close; job completion posts a deterministic message to the change case (no model call); a person's reply resumes the model.

**F33'** Daily detection on the machine. Rehearsals run on demand, or automatically for changes covered by a standing approval (F9') since those need no model. Experiments are on demand only. Applies only in the admin's window.

### 2.3 Approvals verifiable without trusting the account server (F28, F35, F6)

Two workable designs; the first is recommended.

| | (a) Passkey roster, renet verifies the assertion | (b) Org-signed delegation to a team-admin key |
|---|---|---|
| What the org admin signs | Per team: the list of approver passkey credential public keys (part of the F6 object) | Per team admin: a delegation of an approval-signing key held in that admin's browser key slot |
| What the approver does | One passkey tap; the challenge is the hash of the approval fields | One passkey tap to unlock the key, which then signs |
| What renet verifies | A WebAuthn assertion: relying-party hash, user-verified flag, signature over the challenge, credential in the roster | An Ed25519 signature and the delegation chain |
| New code in renet | WebAuthn assertion check (medium) | Small |
| New client code | Small (the tap exists today) | Key generation, sealing, rotation (medium) |
| Lost device | Org admin removes the credential from the roster | Org admin revokes the delegation |
| Fits today's flow | Yes: `private/account/src/services/fix-approval.service.ts:1-18` already builds a passkey challenge | New key purpose |

**F28'** An approval is a team admin's passkey assertion over (org, repository GUID, recipe hash, summary hash, not-after, policy serial). It is verified **by renet** against the approver roster in the org-admin-signed policy. The account server only transports it. It is single-use: the machine journal and the repo history record its use.

**F35'** Approver: a team admin of the repo's team whose passkey is in the org-admin-signed roster, or an org owner or admin. Adding or removing an approver takes effect when an org admin signs the roster.

**F6'** Add: the policy object carries a monotonic serial (as the SSH authority notice does, `renet/pkg/sshca/notice.go:262-284` **[V1]**) and a not-after date. renet refuses to lower the serial, never resets it on a missing state file, and refuses unattended applies when its copy is past not-after. Everything that loosens (F4 checks off, F33 windows, F24 budgets, standing approvals, the approver roster, the machine roster, revocations) lives in this object and nowhere else.

### 2.4 Approval lifetime (F31 against F30, F33)

**F31'** An approval is valid until the end of the next allowed window for that repo, at most 7 days (admin may sign a shorter cap). It ends early on apply failure, starting-point mismatch, use, or revocation (D6). The approval page shows the exact time it will run and expire.

**F30** then stands as written.

### 2.5 Unknown hosts (F24 against F21)

**F24'** Catalogue hosts allowed through the machine cache. Unknown hosts are reachable only from the **data-less fetch step** (no repository data mounted), with a small byte and request allowance. The fork that holds data never reaches an unknown host. Limits per repository per day, across all rehearsals: number of rehearsals, distinct unknown hosts, total request bytes including names and paths; the admin may change them in the signed policy. A host reached in rehearsal is never added to what production may reach during an apply (F22 stands). Threat-list and side-effect classes as ruled.

If the operator wants to keep "unknown hosts from the fork", the minimal alternative is the same wording with "reachable from the fork" plus the per-day limits; the residual leak of on-disk secrets must then be written into the docs.

### 2.6 Secrets (F12 against F8 "copy" and S-D)

**F12'** Repo secret values are not shown after set in any Rediacc surface (CLI `config edit --reveal` / `--dump`, the web editor reveal); the digest is a keyed hash. This is a display and audit rule: a member who can open the config holds the plaintext in their own client.

**F8'** Rehearsal forks get no config secrets; placeholders when the app will not start; an admin may set a test value per key. **"Copy" is available only in a person's work session** opened by the repo owner with step-up, never in a rehearsal, an experiment, or any fork an AI session can reach, and never together with F24' unknown hosts.

**F17' (S-D)** A work session on a copy that will become production may receive production secrets and reach hosts the approver lists for that run. This is the one named exception to F21; it is per run, approved by tap, time-limited and logged with every host reached. Without that approval, licence-bound work goes to S-H.

### 2.7 History tamper protection (F27)

**F27'** History stays per repository and travels with it, with three additions:
1. renet keeps the directory out of every container's reach and compose validation refuses binds under `.rediacc`.
2. Each entry carries a counter and the hash of the previous entry, and is signed by the writing machine. The machine journal holds the head (counter, hash).
3. When a client is present, the head is also stored with the repo's record in the config. On mount renet compares; a shorter or diverging file is reported as "history incomplete" and restored from the journal where possible.

The file is evidence only. Recipe contents stored there are used only when their hash matches an approval (F28') or a rehearsal result signed by a rostered machine.

### 2.8 Production secrets when nobody is online (new F36)

Round 1 offered only the machine-key opt-in or the unattended window. A narrower option: production is already running with its secrets, so the machine already holds them in the running containers' configuration inside the repository **[I]**.

**F36** An unattended apply reuses the secret material the repository was last started with. renet keeps that material in memory-backed storage for the lifetime of the running repository and hands it to the restart inside the apply; nothing new is written to disk and no key leaves a client. If the material is not available (first start after a reboot with no client), the apply waits for a person. Rotating a secret is never part of an unattended apply.

Needs one check before the operator rules: how env-mode secrets reach an autostart repository after a reboot (`renet/cmd/renet/runtime_commands.go:431-434` covers file secrets only **[V]**). If they do not survive a reboot today, F36 costs nothing new; if they are already persisted, say so in the security docs.

### 2.9 Smaller amendments

| Ruling | Amendment |
|---|---|
| F2 | Add: the feed pointer carries a signed date; machines refuse "no findings" from data older than the admin's limit and show "detection data stale" instead. Feed keys are per purpose and rotatable through the signed policy stream. Machines fetch all shards, not only those matching their images. |
| F3 | Add: during the stop, **all** entry points stay closed (HTTP, TCP, UDP) and platform-parked schedulers stay parked until health passes; health runs over loopback. |
| F29 (7) | Reword: "safety copies made by a machine job are recorded in the state mirror with a keep-until mark; gc honours it and also collects machine-made commits past it" (today gc cannot see them at all). |
| D3 | Add: per-step commits are exempt from R16's "newest 5" rule and follow the keep-until mark. |
| F32 | Phase: OS packages and end-of-life first; RHEL family second; language packages third, report-only, scanned in a sandbox. Replace "Go modules via lockfiles" with "Go build information in binaries". |
| F34 | Replace "by hash and name" with "by name and version, and by hash where a source provides one". |
| F11 | Replace "values never touch the server" with "values never reach the account server; they pass through the org's executor in memory". |

---

## 3. Kubernetes deep dive

### 3.1 The kubeconfig exposure, re-checked

- `wireKubeDeps` reads the distro's kubeconfig and writes it to a temp file for the runtime (`renet/cmd/renet/reporuntime_dispatch.go:457-501`) **[V]**.
- That kubeconfig is the file k3s writes with `--write-kubeconfig`; the source comment calls it "the admin kubeconfig" (`renet/pkg/kube/distro/k3s.go:128-131,158-160`; read back at `:481-491`) **[V]**.
- `newExecutor` copies it for the Rediaccfile run, owned by the lifecycle user, mode 0400, and exports it as `KUBECONFIG` (`renet/pkg/reporuntime/kube.go:657-683`, `handKubeconfig` at `:700-731`) **[V]**. Landlock limits which *file* another repo's function can read; it does not limit what the credential can do at the API server.
- `renet kube apply` passes cluster-scoped kinds through, including ClusterRole, ClusterRoleBinding, CRDs and admission webhooks (`renet/pkg/kube/manifest.go:27-49,296-310`) **[V]**.
- A per-repo kube fork runs the same dispatch (`renet/cmd/renet/repository_fork_kube.go:175-211`) **[V]**, so a fork's Rediaccfile holds the same credential, in the same cluster as its parent, whose Secrets live in the parent's namespace.

Verdict: **confirmed, live today** on every cluster with more than one repo. Severity **High**; **Critical** for the program, because "a fork gets no secrets" is not true on clusters while this stands (the fork can ask the API server for them) **[I]** for the end-to-end path, not run. Fix S7.

### 3.2 Primitive by primitive

Effort: S = days, M = one to two weeks, L = a wave. "Foundation" = should it be in this program's foundation wave.

| Docker primitive the program needs | Closest cluster primitive (file:line) | Gap | Effort | Foundation |
|---|---|---|---|---|
| **Per-repo fork** | `renet/cmd/renet/repository_fork_kube.go:50-211`: syncfs, one reflink copy of the repo folder, `markKubeForkConfig` (:161-170), deploy with no secrets (:199), namespace scrub. Proven live (suite 15 test 6) **[V1]**. | Crash-consistent only (syncfs, no quiesce). Fork role is written to a `.rediacc.json` in the fork's own folder (:161-170) **[V]**, which the fork's content can edit. | S | Yes (role from state) |
| **Rehearsal verb** | `packages/cli/src/services/cluster/cluster-fork.ts:379-422` `rehearseCluster` **[V]**: whole-cluster fork to another cluster, `/readyz` gate only (:326-346), then discard. | Wrong unit (cluster, not repo), needs a second cluster, checks no workload, returns `void`, driven from the CLI (`cluster-job.ts:1-11,34-48` **[V]**). Not a base for a repo rehearsal. Box B1 open. | L (new per-repo verb) | No |
| **Egress policy** | `renet/pkg/reporuntime/kube_templates.go:54-105` **[V]**: three ingress NetworkPolicies; comment "Egress stays open by design". | No egress policy, no denial log, no per-fork mode. Whether the embedded k3s enforces NetworkPolicy at all is unproven (`renet/pkg/kube/distro/k3s.go:133-170` passes no CNI flags **[V]**; enforcement is upstream default **[I]**). | M (policy + live enforcement proof); L with a name-based cache | No, except the enforcement proof (S) |
| **Freeze / short stop** | None. Refused at `renet/cmd/renet/repository_freeze.go:153-156` **[V]**. `repo down` deletes the namespace (`renet/pkg/reporuntime/kube.go:237-328` **[V1]**). | Need "scale to zero and keep the namespace", plus a maintenance answer on the route. | M | No |
| **Route guard** | `renet/pkg/router/routes.go:252-281` **[V]**: host is `{svc}--{ns}.{cluster}.{machine}.{base}`; namespace and cluster are stamped by renet (`renet/pkg/kube/manifest.go:226-242` **[V1]**); kube Services get no label routes. | Per-repo forks cannot claim a parent's host: **no S2 analogue**. Residual: author-set `cluster_spans_machines` drops the machine label (`routes.go:272-276` **[V]**), which on a whole-cluster fork reproduces the parent's host name **[I]**; route name `auto-kube-{cluster}-{ns}-{svc}` can collide across namespaces **[I]**. Both void while S7 is open, since an admin credential can edit any Service. | S | Yes, with S7 |
| **Commit / rollback point** | CSI snapshot: `renet/pkg/kubecsi/controller.go:282-330` (`CreateSnapshot`, reflink after syncfs), restore through a volume content source (`:63-166`) **[V]** for the function list, **[V1]** for behaviour. Ceph group snapshot per canary step: `packages/cli/src/commands/repo-release.ts:59-68` **[V1]**. | No repo-level object: a rollback point is N volume snapshots plus the manifests; no restore verb; `repository_commit.go` has no kube branch (grep for kube in commit, gc, merge and `repodiff/mountset.go` is empty **[V]**). Box V1 open. | M | No |
| **Diff** | None. `renet/pkg/repodiff/mountset.go` is Docker-layout only **[V]** (grep). | Each volume is its own LUKS image, so the extent method could run per volume; manifests diff as text. Needs a kube mount set. | M | No |
| **Merge guard** | None; merge has no kube branch. | Not needed if cluster applies never merge (they should not). State it as a non-goal. | none | No |
| **Secrets delivery** | `renet/pkg/reporuntime/kube_templates.go:176-223` **[V1]**: two Opaque Secrets from the same CLI transport; `kube.go:651-656` **[V]** comment: `up()` never sees values. Scrub on fork: `renet/pkg/kube/distro/fork_remint.go:364-388` **[V1]**. | Readable through the admin credential (S7). No at-rest encryption flag for the cluster store **[I]**. The control datastore has no LUKS layer **[V1]**. | S7 = M; at-rest encryption = S | S7 now |
| **Scheduler parking** | `rediacc-role` ConfigMap patched to fork or rehearsal (`fork_remint.go:224-227,389-405` **[V1]**). | Advisory only; nothing suspends CronJobs or scales workers. A platform rule is easy here: set `suspend: true` on CronJobs and scale labelled workers to zero in fork namespaces. | S | Yes (cheap, and Docker gets the same rule) |
| **Image inventory** | None. No reader of pod `imageID` or the CRI **[V1]** (grep). | Small read-only addition: list pods per repo namespace, take image digests. Unblocks F2/F32 parity. | S | **Yes** |
| **Detached jobs** | Per-phase machine jobs driven by the CLI (`packages/cli/src/services/cluster/cluster-job.ts:1-11` **[V]**); a pending phase stops the chain (`:34-48`). | No compound job on the node; cannot run with no client. | M | No |
| **Signed results** | None on either runtime. Only the CSI certificate oracle signs anything on the cluster path **[V1]**. | Build once, runtime-neutral: the result format and machine signing key belong to the Docker foundation wave; the cluster wave adds a producer. | S on top of Docker | Format: yes |
| **Download cache / image mirror** | zot pull-through: `renet/pkg/kube/registry/zot.go:1-16,35-60`, wiring `wiring.go:13-21,77-100` **[V1]**; `--private-registry` flag exists (`k3s.go:158-160` **[V]**) but `cluster create` does not pass it. Spegel: `--embedded-registry` (`k3s.go:155-157` **[V]**), boxes S0/S3 open. `--airgap-bundle` accepted and ignored **[V1]**. | Image mirror is nearly there but unwired and unproven offline. No package cache. Useless as a seal until an egress policy exists. | S to wire; M for offline proof | No (owned by PLAN-cluster-live-proofs) |
| **Canary (cluster-only extra)** | `renet/pkg/router/canary.go:41-83` **[V]**: a Service annotated `canary_of` + `weight` in the **same namespace** becomes a weighted backend of the stable route; "Deliberately NOT fork-based: a canary shares the live data" (:22-29). | Not a rehearsal: the new version writes to live data, so schema changes are the app's burden and rollback is a weight change plus the pre-step group snapshot. Cross-namespace hijack is not possible through annotations (name built from `info.Namespace`, :55) **[V]**. Boxes C4, C6, C8 open. | n/a | No; offer later as a strategy for stateless services |
| **Per-repo history file** | The repo folder `<ds>/repos/<guid>/` travels with fork and clone **[V1]**. | Folder is not encrypted, and is editable by the repo. Use the machine journal until the cluster wave decides. | S | No |

### 3.3 Conclusion for scope

- Foundation wave, cluster side: **S7** (ahead, in the security plan), image inventory, role-from-state, CronJob suspension in forks, the runtime-neutral result format, and one live proof that NetworkPolicy is enforced. All S except S7.
- Named later wave "cluster rehearse and apply": per-repo rehearsal verb, egress policy with cache, scale-to-zero stop, snapshot-set rollback point and restore, per-volume diff. Gated on boxes B1, V1 and the canary boxes closing.
- Out of scope, stated: unattended applies on cluster repos; merge on cluster repos; whole-cluster rehearse as a base for repo upgrades.

---

## 4. Errors in the session record (DECISIONS.md)

Line numbers are DECISIONS.md lines. "Correct" gives what the record should say.

| # | Line | Record says | Correct | Evidence |
|---|---|---|---|---|
| 1 | 9 | `fix` schema at `serve/ai-request-schemas.ts:212`; "no client sends `fix`" | Path is `packages/cli/src/services/serve/ai-request-schemas.ts:212`. The field is attested (`fix: 'refuse'`, :262); the account server is the only allowed producer and never sets it. | **[V1]** |
| 2 | 9 | "advisory.* codes declared only" | The account server emits them (`private/account/src/services/fix-case.service.ts:96-100,118-195`). Only the babysitter has no advisory producer. | **[V1]** |
| 3 | 9 | Fix flow "built but not wired" (composeFixPrompt only) | Wider: the question cards, the banner and `resumeFix` are test-only, and approved fixes are forwarded to `/v1/ai/fix-approval`, a route the executor does not serve (`private/account/src/routes/fix-approvals.ts:50,237`). | **[V1]** |
| 4 | 11 | Egress default seeded at `repository_fork.go:330` | :330 is the lineage seed; the egress seed is `:545-548`, and a failed seed leaves the fork `open`. | **[V1]** |
| 5 | 12 | Tier-2 defect is "no fork check"; a fork could claim the parent's domain | No ownership check at all: any repo can claim any host, entry point or priority; middlewares and TLS options are shared by name across repos. | **[V]** section 1.1 |
| 6 | 13 | "No Rediaccfile test() (rediaccfile.go:239-247)" | Conclusion right, citation wrong: those lines are timeout keys. Function list is `renet/pkg/orchestration/procgroup.go:18-21`. | **[V1]** |
| 7 | 13 | "REDIACC_ROLE=fork exported to hooks but unused" | Unused on Docker. The value is read from `.rediacc.json`, which the repo can write (`renet/cmd/renet/reporuntime_dispatch.go:433-443`). The enum already has `rehearsal`. | **[V1]** |
| 8 | 14 | "cluster rehearse = closest primitive" | It forks a whole cluster onto a second cluster, gates on `/readyz` only, compares nothing and returns no result (`cluster-fork.ts:316-346,379-422`). The closest primitive for this program is the per-repo kube fork. | **[V]** |
| 9 | 18 | "CLI self-update ... (updater.ts:357-377)" | Path is `packages/cli/src/services/update/updater.ts:357-361`. Add: the hash and the binary URL come from the same manifest (:460-477); redirects may leave https (:84-92). | **[V1]** |
| 10 | 18 | Models "replay/downgrade/rollout" covered; only a URL mismatch | Also: no freshness check (`renet/pkg/models/bundle.go:198-200`), trust resets if `state.json` is missing (`install.go:208-214`), one unrotatable key, and the CLI and renet disagree on the pointer format (`bundle/models.ts:40-46` against `bundle.go:83`). | **[V1]** |
| 11 | 22 | Org settings card "MachineKeyCard" (later read as a possible machine roster, consult 9.4) | That key is an X25519 encryption key for unattended checks (`packages/cli/src/services/serve/machine-key.ts:1-5`), not a signing key and not a roster. No machine signing key or roster exists. | **[V1]** |
| 12 | 43 | "forks get NONE (registerFork, secrets-schema.ts:11)" | `registerFork` is in `packages/cli/src/commands/repo-fork-registration.ts:115-125`; it omits the `secrets` map and copies the parent's LUKS credential. On-disk `.env` files and volume contents are inherited. | **[V1]** |
| 13 | 45 | "`config show --reveal` gate (config.ts:253) does not exclude repo secret paths" | `config show` prints a summary only: after the gate it calls `buildSelfHostedDisplay` (`packages/cli/src/commands/config.ts:415-425`), which returns name, id, counts and `sshKey: '(inline)'` (`:28-58`). The CLI leak is `config edit --reveal` / `--dump --reveal`: `renderJsonc` uses the unredacted config when `reveal` is set (`packages/cli/src/commands/config/edit.ts:78-79`) and `--dump` writes it to stdout (`:503-505`); its gate is a TTY check and an audit line (`:447-457`). The web leak is `redactValue`, which reveals any secret leaf with no exclusion (`private/account/web/src/components/config-editor/model.ts:201-209`; hidden list at `:43-47`); the server route "gates accountability, not access" (`private/account/src/routes/console.ts:1488-1492`). Secret values are tagged at `packages/shared/src/config-schema/sensitivity.ts:238`. | **[V]** all |
| 14 | 69 | F20: a read-only fork's writes "go to a RAM tmpfs overlay dropped at stop" | True for the repository mount. Container writable layers, volumes created after start and anonymous volumes persist on disk (`renet/cmd/renet/daemon_containerd_readonly.go:68-100`). The rejection stands. | **[V1]** |
| 15 | 78 | "`repo merge --resolve` can copy DB files today (guard unwired)" | True for bind-mounted stores; named volumes are skipped with `.rediacc`. Add: it also rewrites mode and owner, deletes the pre-merge backup, and follows symlinked directories (S1). | **[V1]**, lead |
| 16 | 97 | F29 (7): "repo gc cannot delete them" implies gc deletes machine-made safety copies today | gc candidates come from the client config; machine-made commits are invisible to it and are never collected. What gc can delete today is an unreferenced `--immutable` fork, the snapshot the CVE runbook tells operators to make. | **[V1]** |
| 17 | 3, 94 | F1 "read the signed result"; F28 "org-signed (F6 path)" | Neither exists: detached job results are unsigned (`renet/pkg/jobs/jobs.go:1-15`), and a team admin (F35) cannot use the org signing key (`private/account/web/src/lib/config-session/ssh-authority.ts:1-27`). Record both as work to build. | **[V1]** |
| 18 | 31 | F6: a compromised account server "can block updates, never loosen limits" | Holds only with a serial and a not-after date; withholding a revocation is a loosening. | reasoning |
| 19 | 49 | F11 "values never touch the server" | They do not reach the account server; they pass through the executor container in memory. | **[V1]** |
| 20 | 100 | F32 "Go modules via lockfiles" | Images carry Go build information in the binary, not lockfiles. | general knowledge |
| 21 | 102 | F34 "known-bad lists by hash and name ... OSV malicious-packages" | That source is name and version; hashes are rare. | **[I]** |
| 22 | 39 | F10 "docs corrections" (two pages, per the consult) | Four pages need correcting (S6). | **[V1]** |
| 23 | 18-19 | Detection sizes cover the planned coverage | Measured for Debian and Alpine only. Raw OSV sizes for the F32 additions (measured 2026-12-07): npm 223 MB, PyPI 38.5 MB, Red Hat 30.8 MB, Go 13.2 MB, Packagist 11.5 MB, Maven 10.6 MB, AlmaLinux 7.8 MB, Rocky 6.5 MB. Reduced sizes not measured. | **[V]** round 1 |

Also in 01-fable-consult.md: 1.7 "Executor time: none" is true for the replay only; 0.7 "TCP/UDP entry points are blocked only by the pause" is right but section 1.9 item 4 misses that entry points reopen when containers start for the migration; 8.4 puts recipe authority outside the repo while 9.2 moves recipe contents inside it.

---

## 5. Questions for the operator (revised, 12)

Recommended option first.

**Q1. Ship a small security plan now, ahead of the program? (amends F10)**
Why this matters: F10 was ruled when the only known problem was fork-to-parent. The problems now confirmed affect customers who never fork or upgrade.
Example: two teams share a machine. Team B's repo labels can take over team A's `shop.example.com`; a "sealed" copy can still look up internet names; a merge can write outside the repository; on a cluster every repo holds the cluster's admin credential.
1. **Yes: S1-S7 as one security plan now; the program-only isolation work stays in the foundation wave (recommended).**
2. Only S1-S3 and S7 now (tenant isolation); S4-S6 with the foundation wave.
3. Keep F10: everything with the program.

**Q2. Who owns a custom domain on a machine? (needed to build S2)**
Why this matters: the fix must decide which repo's claim on a host name is honoured; without a rule it cannot be enforced.
Example: repos `shop` and `blog` both carry a label for `www.example.com`.
1. **A domain belongs to the repo it is registered for in the config (set by a person through the CLI or console); labels for unregistered or foreign domains are dropped and reported. One release reports only, the next enforces (recommended).**
2. First repo to claim it keeps it until removed.
3. Only forks are restricted; other repos keep today's behaviour.

**Q3. What does "applies with nobody present" mean? (F9, F19)**
Why this matters: existing rulings say every production change waits for a team admin and that unattended modes stay off until the lawyers review the consent text. "AI alone" as worded breaks both.
Example: `redis:7.2.4` to `7.2.5` on `shop`, rehearsal passed, Sunday 02:00, nobody online.
1. **Standing approval: an org admin signs a rule once (which repos, same-major image updates named by the signed feed, minimum image age, window, max pause). The machine applies under it; no model runs. New consent text with lawyer review. Database rebuilds need a tap unless the rule names them (recommended).**
2. As 1, signed by a team admin for their team.
3. F9 as ruled: no approver, any tag or image.
4. Every apply needs a tap.

**Q4. How does the machine know an approval is real? (F28, F35, F6)**
Why this matters: today the account server checks the passkey tap and tells the machine. A compromised server could say "approved" with no tap.
Example: a team admin taps to approve the GitLab upgrade.
1. **The org admin signs each team's list of approver passkeys; the machine checks the tap itself (recommended).**
2. The org admin delegates a signing key to each team admin; the machine checks that signature.
3. Only org admins approve, with the org key.
4. The machine trusts the account server.

**Q5. How long is an approval valid? (F31)**
Why this matters: with a fixed 24 hours, an approval given on Monday is dead before a Sunday window, so F30's "runs in the next window" cannot happen.
Example: window Sunday 02:00-04:00; approval on Monday.
1. **Until the end of the next allowed window, at most 7 days, ending early on failure, change of starting point, use or revocation (recommended).**
2. Fixed 24 hours.
3. A number of days the admin sets.

**Q6. Where does the AI's trial-and-error run, and who pays? (F1, F33)**
Why this matters: "no executor time" is true only for replaying a known change. The AI's trying-out runs in the cloud executor and a free org has 15 minutes a day.
Example: the AI needs 40 minutes of attempts to find the right GitLab upgrade.
1. **Two things: a "rehearsal" is a machine job from a fixed change description (free, schedulable, no model); an "experiment" is a normal chat session after a person's click, on the member's provider and the org's executor budget, CLI for free orgs (recommended).**
2. Move the AI loop onto the machine (reverses R48).
3. Leave F1 as worded.

**Q7. Production secrets during an apply with nobody online (new F36)**
Why this matters: restarting production needs its secrets, which normally arrive from a person's client. No ruling covers this.
Example: the 02:00 apply restarts `shop`; no browser or CLI is connected.
1. **The machine reuses the secrets `shop` was last started with, kept in memory only; if they are not available (after a reboot) the apply waits for a person (recommended, pending one code check).**
2. Require the org owner's "machine key" opt-in (secrets sealed to the machine).
3. Unattended applies only for repos with no config secrets.

**Q8. Unknown hosts during a rehearsal (F24)**
Why this matters: "data or internet, never both" (F21) stops being true if the copy that holds data may contact unlisted hosts; a password is far smaller than any upload allowance.
Example: the copy of `shop` holds `.env` with the payment key; a tool contacts a host in no list.
1. **Unknown hosts only from a download step with no customer data mounted; daily limits per repo on rehearsals, hosts and bytes; a host reached in rehearsal never widens what production may reach (recommended).**
2. F24 as ruled, plus the daily limits and the "never widens production" rule.
3. F24 as ruled.
4. Unknown hosts always wait for a person.

**Q9. The "copy" secret policy and work sessions (F8, F12, S-D)**
Why this matters: "write-only" and "copy" pull in opposite directions, and S-D as ruled tests a future production copy with no secrets and no licence server.
Example: the owner marks `STRIPE_KEY` "copy"; an AI session on that copy can print it.
1. **"Copy" only in a person's work session opened by the owner; never in rehearsals or AI sessions. A work session on a copy that will become production may get secrets and listed hosts by a per-run tap, logged (recommended).**
2. Remove "copy"; placeholders and test values only.
3. F8 as ruled.

**Q10. History inside the repository as evidence (F27)**
Why this matters: the file sits where the app itself may reach it; a compromised app could delete upgrade records unnoticed, and compliance evidence is built on them.
Example: last month's entries vanish from `shop`'s history file.
1. **Keep it in the repository, out of containers' reach, entries chained and numbered, chain head kept in the machine journal and with the repo's config record; gaps are reported (recommended).**
2. F27 as ruled.
3. History only in the config under the org key.

**Q11. Kubernetes scope**
Why this matters: the design was made against Docker machines. On clusters there is no sealed network, no stop-and-keep, no rollback point or diff, and a copy can read its parent's secrets until S7 lands.
Example: `shop` runs in a cluster namespace and has an outdated image.
1. **From the start: detection, findings, change cases, Secrets tab, person-run checklist; S7 in the security plan. Rehearsal and apply on clusters in a named later wave after the open cluster proofs. Unattended applies on clusters out of scope (recommended).**
2. Full parity inside this program.
3. Docker only.

**Q12. Detection coverage order (F32)**
Why this matters: the scanner for language packages does not exist, would read tenant files as root every day, and most of its findings cannot be fixed by the customer.
Example: 212 npm findings inside the `nextcloud` image, none fixable by a tag change.
1. **OS packages and end-of-life first; RHEL family second; language packages third, report-only, in a sandbox (recommended).**
2. All four in the first wave.
3. OS packages and end-of-life only.

---

## 6. Still open after round 2

1. Traefik's real precedence between two routers on one host, and between a TCP catch-all and HTTP routers on a shared entry point. Needs the S2 bench proof.
2. How env-mode secrets reach an autostart repository after a reboot. Decides Q7.
3. Whether the embedded k3s enforces NetworkPolicy.
4. End-to-end confirmation of 3.1 on a bench cluster (suite 15 addition in S7).
5. Whether pull, migrate and restore preserve the repository GUID (F28' depends on it).
