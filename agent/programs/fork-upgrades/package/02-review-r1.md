# Fork-based upgrades: independent review, round 1 (2026-12-07)

Reviewed: PROMPT-fork-upgrades.md, DECISIONS.md (F1-F35, D1-D6), 01-fable-consult.md (sections 0-9), PLAN-ai-security-fixes-mobile.md, cve-patch.md, small-model-ai/02-decisions.md, PLAN-cli-approval-tap.md, QUEUE.md, and the code. Read-only; no repo file was edited.

Evidence marks: **[V]** = read in code or plan at the cited lines during this review. **[I]** = inferred (reasoned from code, not executed or not read end to end). Nothing was run live. Paths are relative to `/home/developer/console`; `renet/` means `private/renet/`.

Short names: PLAN = agent/plans/PLAN-ai-security-fixes-mobile.md; DEC = agent/programs/small-model-ai/02-decisions.md; TAP = agent/plans/PLAN-cli-approval-tap.md; CVE = .claude/commands/cve-patch.md.

---

## 0. Verdict in ten lines

1. The core apply design (F3: diff-proven recipe, short stop, restore P) is sound and better than the alternatives. Keep it.
2. **"AI alone" (F9, F19) contradicts four standing rulings** and creates a new unattended mode that the lawyer gate keeps off. It also needs production secrets on the machine with no client present, which the design never addresses.
3. **F1's "no executor time" is true only for the replay, not for the AI's experiment loop.** The model loop runs in the Cloudflare executor (ruling R48 rejected a machine-side loop), every awake second counts (R54), and a free org has 15 minutes a day.
4. **F28 + F35 + F6 do not fit together.** A team admin's passkey tap is verified by the account server today. Nothing a team admin holds can produce a signature renet verifies offline. As ruled, a compromised account server can forge approvals.
5. **F31 (24 h) makes F30 and most windowed applies fail** whenever the admin's window is more than a day away.
6. **F24 breaks F21 for the data that matters most.** Auto-approved unknown hosts with a "small" upload allowance are enough to leak every `.env` secret, and the fork always holds those.
7. **F10 should be reversed for four defects** that are live for customers today (Tier-2 route hijack, DNS under `none`, merge corrupting databases, merge following symlinks as root).
8. Signed-result, machine signing key, org-signed machine roster, admin-signed policy, freshness: **none exists today**. The whole trust chain of the program is new work, and its root (CLI and renet binaries) is verified by a same-origin SHA-256 only.
9. **Kubernetes: about 8 of 41 rulings carry over as built.** Cluster repos have no egress control, freeze, commit, diff, merge, gc, signed result or detached orchestration, and every Rediaccfile gets the cluster-admin kubeconfig. The program should scope cluster repos to detection plus person-run upgrades and say so.
10. Several "verified" notes in DECISIONS.md are wrong in detail (section 1.9).

---

## A. Consistency and correctness of the rulings

### A.1 F1, F9, F33: where the AI loop runs, cost, zero knowledge

Facts:
- The model loop runs inside `rdc serve` in a per-org Cloudflare container (`packages/cli/src/services/ai/loop.ts`, `workers/proxy/src/org-executor.ts:1-8`, `sleepAfter='2m'` at :89). **[V]**
- DEC:129 (R48): "Running the loop on the customer's runner was not chosen." **[V]**
- DEC:141-143 (R53, R54): free orgs get 15 minutes of container-awake time per UTC day; "ALL awake time counts (model waits including a slow BYO GPU, tool calls, the idle tail, a pending card ...); detached jobs on the machine and direct CLI use never count." **[V]**
- PLAN:58: the executor gets the CEK "only from an unlocked browser through a 30-minute grant". Code narrows this to per-request slice keys (`packages/cli/src/services/serve/sliced-config.ts:6-12`). **[V]**
- Detached job results are not signed. renet has two signing sites only: models and the netaudit spool (`renet/pkg/jobs/jobs.go:1-15`, `renet/pkg/netaudit/spool/key.go:24-29`). **[V]**

Consequences:

| Claim in the rulings | Finding |
|---|---|
| F1 "scheduled runs need no browser and no executor time" | True for a **replay** of a known recipe. False for F3's "AI loops on throwaway forks": each model step and each tool call keeps the executor awake. Consult 1.7 "Executor time: none" is wrong for that phase. |
| F33 "rehearse on demand (a person or the AI chat asks)" | The AI chat runs only after a person's click (PLAN:31). So there is no path from "daily scan found something" to a rehearsal without a person. That is consistent with PLAN:31 but it means F9 is never fully autonomous: a member clicks, then no approver is asked. See A.2 item 4. |
| "AI loops until it succeeds" on a free org | 15 minutes a day. One `pg_upgrade` rehearsal outlasts it. At the limit the container stops and commands become detached jobs (R54), so the loop dies mid-way and nothing wakes the model when the job ends. |
| F1 "read the signed result" | No machine signing identity exists. New: a per-machine signing key, an org-signed roster of machine keys, verification in CLI and web. Consult 9.4 noted the roster as unverified; it does not exist. |
| Zero knowledge | Holds if the AI gets only the result summary. It weakens if the AI reads fork logs and diffs freely: R20 redacts at the tool-output fence only (DEC:61), and the fork holds every on-disk `.env`. |

Recommendation: split the verb in two and rule on it.
- **`rehearse` with a declarative change spec** (new tags, optional commands) = one detached job, zero executor time, usable by a schedule. This is what F1 describes.
- **`experiment`** = the interactive AI loop on a fork. It is a normal chat session: person's click, the member's provider, executor budget applies. On a free org it is CLI-only or paid.
- A finished job posts a deterministic line into the change case's automated chat (no model call), and a person's reply restarts the model (PLAN:88).

### A.2 F9, F19, F28: AI-alone applies against existing rulings

Direct contradictions, all **[V]** quotes:

| Existing ruling | Text | Conflict |
|---|---|---|
| PLAN:75 | "Every advisory strategy (Design G) is outside the auto classes and is always asked." | F9 applies a strategy with nobody asked. |
| PLAN:95 | In an unattended window the executor "applies `auto-safe` fixes only. Every other fix, every advisory strategy and every data-loss choice waits as a question card". | Image tag change is not in the auto-safe set (PLAN:37: trim-prune, restart-container, restart-traefik, repo-repair, acme-anchor). |
| PLAN:128, :157 | "production changes wait for a team admin"; approver cards are "answered by a team admin of the team". | F9 has no approver. |
| TAP:49 (D3) | "Always one tap per command, whatever the window: delete, any grand target, any AI-proposed command". | A production apply is a grand target. |
| PLAN:42 | "`autonomyHold` always holds `grand` and `destructive` ... Allowances never reach a grand or destructive hold." | Same. |
| PLAN:99, :351 (LG2, open) | Unattended modes "stay disabled on every install until the consent text version in force is marked reviewed"; "Until then both modes stay off for customers". | F9/F19 are a third unattended mode. PLAN:111: "a new text version asks again". New consent text, new Estonian, German and US reviews. |
| DEC:53 (R14) | Data-risk calls on an original repo "need an AI-made recovery point ... within the last 5 minutes". | P satisfies the intent. Wording says AI-made; P is machine-made. Minor, fix the wording. |
| DEC:49 (R16) | Recovery points beyond "the newest 5 per repo" or 7 days are removed. | B, R, P plus D3's per-step commits exceed five in one rehearsal. R16 clean-up would remove P unless F29(7)'s keep-until mark overrides it. |

Four further problems not raised in the session:

1. **Production secrets with nobody present [I].** Per-repo secrets arrive from the CLI at deploy time; "a runtime never reads the CLI config itself" (`renet/pkg/reporuntime/reporuntime.go:104-110`, cited in consult finding 10). The consult applied this to forks only. An apply at 02:00 recreates production containers; env-mode secrets (`REDIACC_SECRET_*` over stdin, `packages/cli/src/services/executor/renet-launch.ts:35-71` **[V]**) have no source without a client. Options: an executor holding a CEK grant (the unattended window, max 24 h, LG2-gated) or secrets sealed to the machine (the machine-key mode PLAN:98 calls an owner opt-in, LG2-gated). Either way **F9 depends on a lawyer-gated mode, and F1's "no executor" does not hold for the apply**. How autostart repos get env secrets after a reboot was not settled in this review (`renet/cmd/renet/runtime_commands.go:431-434` covers file secrets only).
2. **F9 does not bound which image.** "Image tag/digest changes" lets the AI change `postgres:15` to `evil/postgres:15`, or to a tag an attacker pushed an hour ago. Needed: same registry and repository name, target version named by the signed detection feed or the signed template catalogue, and F34's minimum release age **on** by default for AI-alone (it is "optional" today).
3. **F19 widens F9 from patch bumps to database major-version rebuilds.** The letter of F9 allows it ("Rediacc-signed template catalogue"), but a PostgreSQL 15 to 17 rebuild with nobody present is a different risk class from a patch tag. No playbook exists yet. Suggest: AI-alone is limited to the same major line until playbooks have a live-proof record.
4. **Any member's click starts a production change.** Under F33 + F9 a non-admin member asks the chat to rehearse; if the change qualifies, production is changed in the next window with no team admin involved. That bypasses PLAN:157 approver routing. If F9 stays, it needs an admin-signed standing policy per team or repo ("these repos may take patch-level changes alone"), which is then the approval.

Reframing that keeps the operator's goal: call it a **standing approval**, not "AI alone". An org admin signs a policy: "repo X may take same-major image updates that pass rehearsal, in window W, max pause N". That is a person's consent given in advance, it fits PLAN:149's "standing allowance" scope, and it removes the conflict with PLAN:75/128. It still needs the consent text and lawyer review, and item 1 still needs solving.

### A.3 F31 (24 h) against F28, F30, F33

- F33: "production applies only in the admin's window." F30: after a failover "the approved upgrade stays valid and runs in the next allowed window". F31: fixed 24 h.
- Example: window is Sunday 02:00-04:00. Admin taps on Monday. The approval is dead on Tuesday. F30's promise is false for every window more than a day away.
- The consult recommended an admin-set expiry such as 7 days (Q-port-3 option 1); the operator chose option 3.
- 24 h does match the existing `fix_approvals` row (`expires_at` 24 h, PLAN:158) **[V]**, which is probably why it felt right. But that row guards an approval used minutes later in a live session, not a queued change.
- Second-order risk: 24 h pushes admins to approve at 01:55 or to widen windows to "always", which defeats the window.

Options: (a) the approval is valid **until the end of the next allowed window, capped at N days (default 7)**, plus D6's early-end triggers; (b) keep 24 h and let the approver pick the slot inside it; (c) keep as is and accept that windowed applies need a same-day tap.

### A.4 F28 + F35 + F6: who signs an approval

- F35: approver is "team admin of the repo's team (passkey tap ...)".
- F28: "an approval is org-signed (F6 path)". F6: signed "with the org admin's key (unlocked in the browser, like the SSH authority notice)".
- The SSH authority private key is "sealed to owner and admin member keys" and opens only in their browser (`private/account/web/src/lib/config-session/ssh-authority.ts:1-27`) **[V]**. A team admin cannot open it.
- Today's passkey approval is an assertion over `SHA-256("rediacc-fix-approval-v1"||approvalId||planHash||nonce)` verified **by the account server** (`private/account/src/services/fix-approval.service.ts:1-18,38-46`) **[V]**. The executor then trusts a "worker-attested approver" (PLAN:158).
- So under F35 as ruled, renet either trusts the account server's word (a compromised server forges approvals, contradicting F6's "can block updates, never loosen") or cannot verify at all.
- The consult flagged this as open (9.10 item 3). It was never asked.

Fix: the admin-signed policy carries a **roster of approver passkey public keys per team**. renet verifies the WebAuthn assertion itself against that roster. Adding or removing an approver is an org-admin signature. This keeps F35 and F6 both true. Cost: WebAuthn assertion verification in Go, and roster upkeep.

Related gap in F6: "can block updates, never loosen" is false in two cases.
- **Withholding a tightening is a loosening.** D6 voids approvals by "admin revocation"; a compromised server that withholds the revocation list lets the apply run. Needed: a signed "valid until" on the policy and refusal of unattended applies when the cached copy is older than a limit (consult 1.8.3 left this undecided).
- **Rollback to an older signed copy.** The sshca notice has a monotonic serial (`renet/pkg/sshca/notice.go:262-284`) **[V]**; the new policy object must copy that, and must not copy pkg/models' first-use behaviour (a fresh state file accepts any old signed pointer, `renet/pkg/models/install.go:208-214`) **[V]**.

Also F4 and F33: "pickable on/off from the org's admin configuration" and "admin-changeable on the org settings page". Turning the malware check off or widening the window is a loosening. Both must travel in the admin-signed object, not in `org_security_settings`, which reaches renet in no form today (`private/account/src/db/schema.ts:753-784`) **[V]**.

### A.5 F12 write-only against F8 "copy", S-D, and the facts

- F12's premise is partly wrong. DECISIONS.md says `config show --reveal` (config.ts:253) leaks repo secrets. It does not: its output is `buildSelfHostedDisplay`, names and counts (`packages/cli/src/commands/config.ts:28-58`) **[V]**. The leaking paths are `rdc config edit --reveal` / `--dump --reveal` (`packages/cli/src/commands/config/edit.ts:79,503-505`) and the web reveal (`private/account/web/src/components/config-editor/model.ts:201-209`) **[V]**.
- **Write-only is a display rule, not a security boundary.** The web route's own comment says reveal "gates accountability, not access": the browser already holds the plaintext (`private/account/src/routes/console.ts:1493-1523`) **[V]**. Anyone who can open the config can read the value with their own tooling. The ruling is still worth having (it stops casual and AI-visible disclosure) but must not be sold as "nobody can read it".
- **F8 "copy" is a reveal by another road.** A "copy" secret lands in a fork where a person or an AI has a shell; `env` prints it. F12 says "write-only everywhere"; F8 lets the owner mark a key "copy". Reconcile: a "copy" fork is never one an AI or a non-owner member gets a shell in, and it is never eligible for F24's auto-approved hosts.
- **"Copy" contradicts F1** for unattended runs: the value must rest on the machine (sealed), which is the machine-key danger of PLAN:98.
- **S-D (work on a copy, then swap).** The copy becomes production, so the installer and the health check need the real secrets and often the vendor's licence host. F21 says licence, mail, payment and webhooks are "never reachable from a fork"; consult 4.2 S-D admits "a deliberate exception to the F8 seal". As ruled, S-D's copy is tested without secrets and cannot activate a licence. Either S-D gets a named, per-run, person-approved exception (data and internet together, logged), or licence-bound work goes straight to S-H. This needs a ruling.
- **Digest oracle (live today).** `repo secret get` returns the first 8 hex characters of an unsalted SHA-256 (`packages/cli/src/schema/fingerprint.ts:35-39,69`, `packages/cli/src/commands/repo-secret.ts:147`) **[V]**. F11 shows this digest in the web tab and puts it in audit events. For a low-entropy secret it is an offline guessing oracle. Use an HMAC under a CEK-derived key, as PLAN:76 already does for `subject_hash`.
- F11 "values never touch the server": true for the account server; the value does pass through the Rediacc-operated executor container in memory. That matches the existing model; word it that way.

### A.6 F24 auto-approved hosts against F21 "data or internet, never both"

- The fork always holds on-disk `.env` files (consult 2.1, docs `ai-agents-safety-secrets.md:54,61`) **[V]**. A full `.env` is a few hundred bytes.
- F24: "unknown hosts allowed with the smallest allowance (per-connection upload cap + total upload budget per rehearsal)". Any non-zero budget carries a database password or an API key. The request path and host name carry data even with a zero body budget (consult 7.6 says so).
- F33 makes rehearsals on demand, with no ruled limit on count. Budget per rehearsal times unlimited rehearsals is unlimited.
- So F24 turns F21 from a rule into a rate limit, exactly for the smallest and most valuable data. The operator chose F24 to avoid list upkeep; the consult's alternative (unknown = held for a person) was the F21-consistent one.
- Escalation chain **[I]**: consult 5.6 item 2 builds the production allow-set for an autonomous apply from "destinations the rehearsal attempted and the lists allow". If "auto-approved unknown" counts as "the lists allow", a host the AI (or a malicious image) touched in rehearsal becomes reachable from production with real secrets. F22 says unknown hosts are refused during an autonomous apply; the two texts must be reconciled explicitly: **auto-approval in rehearsal never widens production**.

Options: (a) unknown hosts get **download only through the data-less fetch stage** (consult 4.2 supporting piece), never from the fork that holds data; (b) keep F24 but only for forks proven to hold no on-disk secret files and with a per-repo daily budget; (c) keep F24 as ruled and document the residual leak.

Present-day holes under the same principle, all **[V]** unless marked:
- Loopback is accepted in every egress mode (`renet/pkg/egress/rules.go:121-132`), and the eBPF filter explicitly allows the systemd-resolved stub 127.0.0.53 (`renet/pkg/ebpf/socket_isolation.c:144`). Under `none` a fork can resolve names: a DNS tunnel on any Ubuntu-default host.
- `oifname "lo" accept` also matches traffic to the host's own addresses **[I]**, so a sealed fork reaches every host listener on 0.0.0.0, Traefik included, and through Traefik other repos' public routes.
- `registry` mode is an IP set (`renet/pkg/egress/apply.go:197-240`); `storage.googleapis.com` is in the list (`policy.go:101-120`), so a fork can upload to any GCS bucket **[I]**.
- Egress fails open: a failed seed is a warning and the effective policy is then `open` (`renet/cmd/renet/repository_fork.go:545-548`); a recreated cgroup is unrestricted until the next apply (`policy.go:35-40`).
- The planned machine download cache will itself listen on loopback. It becomes the one sanctioned hole; its allow-list is the whole defence.

### A.7 F27 per-repo history inside `.rediacc/` against tampering

- No rule stops a container from bind-mounting `./.rediacc/...`: `renet/pkg/dockerpolicy` has no `.rediacc` rule (grep, this review) and the compose bind rule is the repository's own scope (`renet/pkg/compose/validate.go:29-35`). **[I]** from absence. Rediaccfile hooks run with the repo mount. So the file is writable by repo content, as the consult assumed.
- The consult's rule "the file is evidence, never a grant" (8.4 rule 1) handles that. **But F28 then moved the recipe's file contents into the same directory** (consult 9.2: "the 'after' version of each config file is stored beside the recipe in `.rediacc/rehearsal/`"). For a person-approved change the approval hash protects it. For an F9 change there is no approval; the only binding is machine-signed evidence, which does not exist yet (A.1) and which a compromised app on production could race.
- `.rediacc` is excluded from `repo diff` (`renet/pkg/repodiff/filter.go:21-28`) **[V]**, so tampering there is invisible to the diff oracle by construction.
- Deletion of entries is undetectable from the file (consult 9.6). On a restore to a new machine there is no journal, so history silently shortens. For compliance evidence (F4) that is a real weakness: evidence a tenant workload can delete is not evidence.
- F25 says observations are "sealed at rest (key per F27 placement)". Inside the repo they are covered by the repo's LUKS only, and readable by every container that mounts the path. That is a weaker seal than F25 reads.

Recommendation: keep F27 for portability, and add: (1) renet mounts `.rediacc/rehearsal` outside every container's reach and compose validation refuses binds under `.rediacc` (foundation wave); (2) entries form a hash chain whose head is in the machine journal and, when a client is present, in the config under the org key, so truncation is detectable; (3) compliance evidence is exported from the signed chain, not read from the file as is.

### A.8 F32 language packages against F2 storage sizes

Measured in this review (raw OSV export zip sizes, HTTP HEAD on 2026-12-07) **[V]**:

| Ecosystem | Raw zip | Note |
|---|---|---|
| Debian | 91.7 MB | reduced to 552 KB in round 2 (0.6 %) |
| Alpine | 10.2 MB | reduced to 204 KB |
| Ubuntu | 932 MB | round 2 estimate about 1 MB reduced |
| Red Hat | 30.8 MB | not measured reduced |
| AlmaLinux / Rocky | 7.8 MB / 6.5 MB | not measured reduced |
| npm | 223 MB | mostly malicious-package entries **[I]** |
| PyPI | 38.5 MB | |
| Maven / Go / Packagist | 10.6 / 13.2 / 11.5 MB | |

- Storage is **not** the problem: by the Debian ratio the language shards are a few MB each **[I]**. F2's placement holds.
- The unpriced part is the **inventory**. F2 and F32 assume a scanner that reads lockfiles, `node_modules`, `site-packages` and rpm/dpkg/apk databases inside every image layer. DECISIONS.md itself records "no outdated detection, registry lookup or SBOM/inventory anywhere". Layers live inside each repo's own Docker root (`.rediacc/docker/data`, `renet/pkg/daemon/setup.go:119`), so the scan runs per repo, daily (F33), as root over tenant-controlled file trees. That is a parser attack surface on the host and a CPU and IO cost nobody estimated.
- "Go modules via lockfiles" is wrong for images: a built Go image has no `go.sum`; the data is in the binary's build info. RHEL-family matching needs the rpm database and vendor backport data, not upstream version compare.
- A language-package finding almost never maps to an "image tag change", so it never qualifies for F9; for third-party images the customer cannot fix it at all. Expect many findings with no action. That is the noise problem the Aikido notes describe.
- F2 fetches "only shards for their images' OS releases". The consult (7.3) notes that a per-need fetch tells the storage provider what the customer runs. With language shards the pattern is more identifying. Fetch all shards, or pad.
- F34 "known-bad lists by hash and name": OSV malicious-packages entries are name and version, rarely hashes **[I]**. "By hash" needs another source or it is name-only.

Suggest phasing: OS packages (Debian, Ubuntu, Alpine) and end-of-life first; RHEL family second; language packages third, report-only, with a noise budget.

### A.9 Other inconsistencies and factual errors in the session record

| Item | Finding |
|---|---|
| F2 "signed with renet's pkg/models scheme" | The scheme has **no freshness check**: `PublishedAt` is parsed for format only (`renet/pkg/models/bundle.go:198-200,244-246`) **[V]**. For a vulnerability feed, a frozen feed means "nothing to fix" forever. One key signs pointer and manifest, with no rotation or revocation (`bundle.go:118-128`, `keys/keys.go:5-12`) **[V]**. F2 must add a signed date, a maximum age, and a rotation story before reuse. |
| F2 "on-prem account server serves /vulndb/, offline bundle carries a snapshot" | The path this copies does not work today. renet's daily unit has no `--origin` (`renet/cmd/renet/models_units.go:36`) so it always calls data.rediacc.com; the CLI bundle expects `version` as a string while renet signs a number (`packages/cli/src/services/server/bundle/models.ts:40-46` against `renet/pkg/models/bundle.go:83`) **[V]**, so `rdc server bundle` with models fails against a real pointer **[I]**. "Air-gapped identical" rests on plumbing that has never run. |
| DECISIONS "advisory.* codes declared only" | Wrong. The account server emits them through `syncFinding` (`private/account/src/services/fix-case.service.ts:96-100,118-195`) **[V]**. Only the babysitter lacks a producer. |
| DECISIONS "`fix` at serve/ai-request-schemas.ts:212" | Path is `packages/cli/src/services/serve/ai-request-schemas.ts:212`. The field is attested (`fix: 'refuse'` at :262), so "no client sends it" should read "the account server never sets it" **[V]**. |
| DECISIONS "rediaccfile.go:239-247: no test()" | Those lines are timeout directive keys. The function list is `renet/pkg/orchestration/procgroup.go:18-21` **[V]**. Conclusion stands. |
| DECISIONS "repository_fork.go:330" egress seed | Lineage seed is :330, egress seed :545-548 (consult corrected it) **[V]**. |
| F20 "read-only fork writes go to RAM" | Partly. Container writable layers, volumes created after start and anonymous volumes persist on disk (`renet/cmd/renet/daemon_containerd_readonly.go:68-100`) **[V]**. The rejection still stands; the stated reason is incomplete. |
| F29(7) "repo gc can delete safety copies" | Narrower than stated. gc candidates come from the client config (`packages/cli/src/commands/repo-maintenance.ts:184-188`) **[V]**; a machine-made commit that is not in the config is never a candidate, so it is **never collected** (a disk leak), not deleted. The live risk is the opposite case: `repo fork --immutable` safety snapshots, which CVE:51-76 tells operators to make, are unreferenced and are gc candidates. |
| F3 "any failure restores P losslessly" | Three exceptions the rulings do not name. (1) **TCP/UDP entry points reopen as soon as containers start**: routes are generated per running container (`renet/pkg/router/routes.go:351-395`) and the maintenance overlay is HTTP-only (`renet/pkg/proxy/freeze.go:261-262`) **[V]**. During migration and health a database port or SMTP port accepts writes that a rollback then loses. (2) **Production's own crons and workers start with `compose up`** in the health phase; a job that charges a card or sends mail, then a restore of P, replays the job **[I]**. (3) Changes to outside state (external database, licence seat), which consult 5.4 does name. The apply needs "start with schedulers parked and all entry points closed until health passes" for production too. |
| F3 and Tier-2 labels | A Tier-2 router with `priority` above 2^30 outranks the maintenance overlay (`renet/pkg/router/labels.go:296-302`, `renet/pkg/proxy/freeze.go:49-51`) **[V]**. A repo can serve through its own "closed" state. |
| F14 / F10 scheduler parking by role | `REDIACC_ROLE` is read from the tenant-writable `.rediacc.json` (`renet/cmd/renet/reporuntime_dispatch.go:433-443`) and fork status from container labels (`renet/pkg/router/routes.go:242`) **[V]**. Platform parking and the route guard must take fork status from renet's own state mirror. |
| F8 "trust only rehearsals with none/placeholder values" | Config-managed secrets only. On-disk `.env` secrets are in every rehearsal. The trust rule sounds stronger than it is. |
| F13 | Consistent with R14 and PLAN:150. No issue. |
| F17 ladder, F18, F22, F23, F25, F26, D1, D2, D4, D5 | No contradiction found. D3 against R16: see A.2. |
| PROMPT scope item 2 "scheduled and on demand" | F33 rules rehearsals on demand only. A deliberate narrowing; note it in the plan so reviewers do not treat it as an omission. |

---

## B. Security review (threat model)

Severity: Critical = production compromise or secret loss with no person in the loop; High = same with a precondition; Medium = bounded leak or integrity loss; Low = information only. "Stops it" names the ruling or box. **MISSING** = no ruling covers it.

### B.1 The AI as adversary or confused deputy

| # | Attack | Sev | Stops it | Gap |
|---|---|---|---|---|
| 1 | Prompt injection through fork logs, changelogs, advisory text or image labels steers the recipe | High | F3 (renet derives the recipe from the diff), F9 (structural limits), F14 (AI cannot add churn patterns) | Residual: the AI still picks the target version. |
| 2 | AI swaps the image name or picks a fresh malicious tag under "tag change" | Critical under F9 | F34 partly | **MISSING**: same-repository rule, feed-named target, minimum age on by default (A.2 item 2). |
| 3 | Rehearsal evasion: image behaves on the fork, attacks on production | High | F22 during the apply window; D2 for file writes | **MISSING** after the window: a grand repo's egress is open again (`renet/pkg/egress/policy.go:253-258`). No standing egress baseline for production. |
| 4 | AI reads `.env` on the fork and leaks it through the model provider or an allowed host | High | R20 redaction at the fence; F21 | F24 reopens the host path (A.6). Redaction stubs carry an unsalted 32-bit hash (A.5). |
| 5 | AI hides files from review: `repo diff` skips managed names at any depth, merge skips them at top level only (`renet/pkg/repodiff/walk.go:33` against `renet/pkg/repomerge/merge.go:134-142`) **[V]** | Medium | F3 does not use merge | The diff oracle inherits the blind spot: a nested `src/.envrc` or `docs/CLAUDE.md` changed on the fork is invisible. Fix in the foundation wave. |
| 6 | AI asks for unlimited rehearsals to drain budgets or exfiltrate by rate | Medium | none | **MISSING**: per-repo daily rehearsal count and upload totals. |
| 7 | A member with no approver role triggers an F9 production change | High | none | **MISSING** (A.2 item 4). |
| 8 | Model spend with no consent (auto-woken loop after a job ends) | Medium | PLAN:31 | Hold the line: job completion posts a deterministic message only. |

### B.2 Compromised account server (cloud Worker or on-prem)

| # | Attack | Sev | Stops it | Gap |
|---|---|---|---|---|
| 9 | Forge a team admin's approval | Critical | F6 intends to | **MISSING**: approvals are server-attested today (A.4). |
| 10 | Withhold a revocation or a tightened policy | High | none | **MISSING**: policy freshness limit for unattended applies. |
| 11 | Replay an older, looser admin-signed policy | High | none stated | Needs the sshca serial rule, and no first-use reset. |
| 12 | First-use capture: `InstallFromNotice` trusts the authority the notice itself names (`renet/pkg/sshca/machine.go:140-163`) **[V]** | High at enrolment | by design | The policy trust root inherits this. State it; offer a hand-verified fingerprint for regulated installs. |
| 13 | Flip F4 checks off or widen the F33 window through unsigned settings | High | F6 if applied | Must be in the signed object (A.4). |
| 14 | Serve a stale vulnerability feed ("no findings") | Medium | F2 signature | **MISSING**: maximum age. |
| 15 | Start rehearsals or read results at will | Medium | results signed (planned) | The server already brokers executor sessions; a compromised server with a live CEK grant acts as the user. Existing exposure, unchanged. |
| 16 | Read observations (customer's vendor list) | Low | F25, F27 | Fine if no server copy is added. |

### B.3 Compromised machine (root)

| # | Attack | Sev | Stops it | Gap |
|---|---|---|---|---|
| 17 | Forge rehearsal evidence so an F9 change runs elsewhere | Medium | F28 (replay on the new machine first) | Adequate. Root on a machine already owns its repos. |
| 18 | Replay an org-signed approval on another repo or org | Low | GUID and org in the signed fields (consult 9.3) | Depends on GUID behaviour on restore, unverified (consult 9.10 item 1). Fork GUIDs are distinct (`renet/cmd/renet/repository_fork.go:43`) **[V]**. |
| 19 | Read secrets sealed to the machine key (F8 "copy", unattended apply) | High | none | Inherent to sealing. Reason to keep "copy" and machine-held production secrets as owner opt-ins with their own consent text. |

### B.4 Malicious image or package

| # | Attack | Sev | Stops it | Gap |
|---|---|---|---|---|
| 20 | Poisoned upstream tag auto-applied within hours | Critical under F9 | F34 known-bad lists, optional minimum age | Lists catch yesterday's malware (consult 7.2). Make minimum age the default for unattended applies, with a signed override for KEV-listed fixes. |
| 21 | Package fetched at container start on production bypasses the cache | High | consult 5.8 names it; F34 "exactly the rehearsed bytes" | Enforceable only if production fetches go through the cache during the window; that needs the grand-egress change (F22). |
| 22 | Malicious image crafts file trees to attack the inventory scanner on the host | High | none | **MISSING** (A.8): run the scanner unprivileged, in a sandbox, with size and time limits. |
| 23 | Malicious compose in a fork claims the production host name through Tier-2 labels | High, **live today** | F10 fix (planned) | See C1. |

### B.5 Malicious tenant on the same machine

| # | Attack | Sev | Stops it | Gap |
|---|---|---|---|---|
| 24 | Route injection across repos: unprefixed Tier-2 middlewares and TLS options merged last-wins (`renet/pkg/router/routes.go:542,548,644-646`); a `HostRegexp` rule with high priority catches every host on the machine (`labels.go:261,296-302`) **[V]** | High, **live today** | none | New defect C16. |
| 25 | Poison the shared download cache or image mirror for another repo | High | D4 does not say | **MISSING**: cache entries keyed by content hash and verified, or one cache namespace per org. |
| 26 | Learn another tenant's stack from cache hits or timing | Low | none | Accept or partition. |
| 27 | A sealed fork reaches host listeners and other repos through loopback and host addresses | Medium, live | eBPF cross-repo block (unverified, consult 2.1) | Needs the loopback isolation proof (consult 2.2 item 6). |
| 28 | Resource starvation: rehearsals beside production | Medium | consult 1.7 (one rehearsal per machine, low weight) | Not yet a ruling. Add as D7. |

### B.6 Signed-feed key compromise, replay, downgrade

| # | Attack | Sev | Stops it | Gap |
|---|---|---|---|---|
| 29 | Feed key stolen: attacker hides advisories, marks bad hosts good, names a malicious "fixed" version | Critical with F9 | consult 7.6: separate keys per purpose | **MISSING**: rotation and revocation (single build-time key, `renet/pkg/models/keys/keys.go:5-12`). Rotation needs a renet release, and renet's own delivery is unsigned (30). |
| 30 | Release origin compromise: CLI self-update checks a SHA-256 taken from the same manifest as the binary (`packages/cli/src/services/update/updater.ts:357-361,460-477`); redirects may go to http with no hop limit (:84-92); renet ships inside the CLI binary **[V]** | Critical, **live today** | none | Every signature in this program is verified by code that is itself unsigned. Fix before the program adds weight to it. |
| 31 | Freeze attack on the feed or the catalogue | Medium | monotonic Seq | **MISSING**: maximum age (same as 14). F24's reputation data has it; F2's detection data does not. |
| 32 | Signed `Rollback` flag used to downgrade (`renet/pkg/models/install.go:222-224`) | Medium | needs the key | Acceptable; document. |
| 33 | Approval reuse after a deliberate rollback (files match the before-hashes again) | Medium | D6, F31 | Add: an approval is single-use, recorded in the machine journal and in the repo chain. |
| 34 | Recipe replay on a restored older copy | Medium | before-hash check | Same single-use rule; journal absent on a new machine, so bind single-use into the approval's counter in the signed policy stream. |

### B.7 Side channels

| # | Channel | Sev | Note |
|---|---|---|---|
| 35 | Shard fetch pattern reveals the customer's OS and language stack to the storage provider | Low | Fetch whole sets or pad (A.8). |
| 36 | DNS names and request paths as an upload channel | Medium | Rehearsal resolver (consult 5.3); F24 budget must count names and paths. |
| 37 | A fork can tell it is a fork (role, empty secrets, sink addresses) | n/a | Enables attack 3; accept and rely on digest pinning and D2. |
| 38 | Fork public host name is guessable (`{svc}-fork-{tag}...`, `renet/pkg/router/routes.go:303-322`) | Medium, live | F8 "no public route" for rehearsal forks. Ordinary forks keep it; they serve production data with production accounts. |
| 39 | 8-hex secret digest in UI and audit | Medium, live | A.5. |
| 40 | Pause length and window timing reveal maintenance to outsiders | Low | Accept. |

### B.8 The defences that are missing, in order of weight

1. Approval verification that does not trust the account server (attack 9).
2. Image identity and age rules for unattended applies (2, 20).
3. Signed release chain for CLI and renet (30) and key rotation for feeds (29).
4. Policy freshness and anti-rollback (10, 11, 14, 31).
5. Production closed on all entry points and schedulers parked until health passes (A.9).
6. F24 reconciled with F21 (4, 36).
7. Scanner sandbox (22). Cache partitioning (25). Rehearsal rate limits (6).
8. Member-triggered unattended change (7).

---

## C. Defects found during discovery, re-verified

"Live" = affects customers on the current release. "Program" = matters only once the program builds on it. Fix timing: **Now** = ahead of the program as a security fix; **Foundation** = the program's first wave (F15); **Later**.

| # | Defect | Verified | Sev | Live | Fix |
|---|---|---|---|---|---|
| C1 | **Tier-2 label routes have no fork check.** `GenerateTier2Routes` never reads `rediacc.is_fork`; the rule and `priority` are copied as written; no host ownership check. | **[V]** `renet/pkg/router/routes.go:478-608`, `labels.go:261,296-302`, `docker.go:218-222`. Which router wins a tie is **[I]**; with a `priority` label the fork wins by Traefik's rules. Not run live. | High | Live | **Now** |
| C2 | **Merge database guard not wired.** `PlanMerge`, `IsDatabasePath`, `ErrMergeDatabaseVolume` have no non-test caller. Heuristic is path components only; misses bind mounts such as `./pgdata`, SQLite, and every named volume. | **[V]** `renet/pkg/repository/merge_plan.go:88-97,116,130`; `renet/cmd/renet/repository_merge.go:87-190`. | High | Live | **Now** (refuse), heuristic rewrite in Foundation |
| C3 | **`repo merge --resolve` copies database files one by one**, rewrites them mode 0644 owned by root, and deletes the pre-merge backup on success. | **[V]** `renet/pkg/repomerge/merge.go:47-118,180-184`; `repository_merge.go:212`. | High (data corruption) | Live | **Now** with C2 |
| C4 | **Freeze self-thaws; overlay is HTTP only.** Thaw at `--max` (default 30 min, no infinite). TCP/UDP is held by `docker pause` only; read-only-root containers, containers started later, hooks and shells are not paused. | **[V]** `renet/pkg/repository/freeze.go:45,119-173,288-294`; `renet/pkg/proxy/freeze.go:261-262`. DECISIONS' "HTTP-only" is right for routing, overstated for writes. | Medium today; High for the program | Live (docs promise "Data loss: None" for S3a, `security-advisories-fixes.md:41`) | Foundation |
| C5 | **`composeFixPrompt` never called**; `strategyQuestion`, `approverCard`, `scopeQuestion`, `egressQuestions`, `dataLossQuestion`, `FixPromptBanner` are test-only. | **[V]** `packages/cli/src/services/ai/fix-prompt.ts:158`, `fix-questions.ts:33-150`. | Medium (promised feature absent) | Live as a docs gap | Program (F7 owns it) |
| C6 | **Nobody sets `fix`.** The account server, the only allowed producer, never does. `resumeFix` has no caller. | **[V]** `packages/cli/src/services/serve/ai-request-schemas.ts:212,262`; `private/account/src/routes/console-ai.ts:106,1265-1270`; `packages/cli/src/services/ai/background-task.ts:242`. | Medium | Latent | Program |
| C7 | **Models base URL mismatch** (CLI: releases.rediacc.com/models; renet: data.rediacc.com/models). | **[V]** `packages/cli/src/services/server/bundle/models.ts:59-61`; `renet/pkg/models/source_http.go:15`. | Medium | Latent (nothing published) | Foundation, before F2 reuses the scheme |
| C8 | **CLI self-update not signature-verified**; hash and binary URL from one manifest; https-to-http redirects; host overridable by config. renet has no verification of its own. | **[V]** `packages/cli/src/services/update/updater.ts:39-40,84-92,357-361,460-477`; `packages/cli/src/services/renet/renet-binary-transfer.ts:239-245`. | Critical (supply chain) | Live | **Now** |
| C9 | **Reveal paths expose repo secret values.** Not `config show --reveal` (that is refuted); it is `config edit --reveal`/`--dump` and the web reveal. | **[V]** `packages/cli/src/commands/config/edit.ts:79,419-457,503-505`; `private/account/web/src/components/config-editor/model.ts:43-47,201-209`. | Low to Medium (owner/admin, step-up, audited; plaintext is in the browser anyway) | Live | Foundation, with the F16 secrets plan |
| C10 | **`repo gc` and safety copies.** Immutable forks used as safety snapshots are gc candidates; no keep mark exists. Machine-made commits outside the config are never collected. | **[V]** `packages/cli/src/commands/repo-maintenance.ts:31-56,184-188`; `renet/cmd/renet/repository_gc.go:126-165`. Mitigation: dry run unless `--apply`. | Medium | Live (CVE runbook snapshots) | Foundation (F29 rule 7), plus an orphan sweep |
| C11 | **Wrong docs pages.** There are more than two. (a) `risk-free-upgrades.md:58` "becomes the latest clone", :68-69 "Zero Downtime", :52-54 "Hourly Snapshots". (b) `security-advisories-fixes.md:15,40,41,42,51-56` describes cards and gates that have no caller. (c) `tutorial-forking.mdx:83` "no API keys, no database passwords" (consult; not re-read here). (d) `ai-agents-safety-secrets.md:62` "Per-fork egress allowlists are not available yet" is stale. | **[V]** for a, b, d against `renet/pkg/functions/commands/repository_register.go:259-264`, `packages/shared/src/advisory/strategies.ts:83-93,112`, `packages/cli/src/commands/repo-policy.ts:37,180-233`. | Medium (customers rely on false safety claims) | Live | **Now** (text only) |
| C12 | **Loopback DNS stub reachable under egress `none`**, and all host listeners through `lo`. | **[V]** `renet/pkg/egress/rules.go:121-132`, `apply.go:167,243-244`, `renet/pkg/ebpf/socket_isolation.c:144`. Host-address reach is **[I]**. | High | Live for any customer relying on `none` | **Now** |
| C13 | **Grand repos cannot restrict egress.** By design. | **[V]** `renet/pkg/egress/policy.go:253-258`; `renet/cmd/renet/repository_egress.go:100-105`; `packages/cli/src/commands/repo-policy.ts:452-456`. | n/a today; blocks F22 | Program | Foundation |

Added by this review:

| # | Defect | Verified | Sev | Live | Fix |
|---|---|---|---|---|---|
| C14 | **Three-way merge follows symlinks as root.** `os.MkdirAll`/`os.WriteFile`/`os.Remove` into the result mount follow links; header says symlinks are "reported as conflicts" but the walk skips them. A fork with `a -> /etc` plus the other side's `a/cron.d/x` writes to the host. | **[V]** code at `renet/pkg/repomerge/merge.go:9-11,116,150,165,180-184`; exploit **[I]**, not run. | Critical if confirmed (tenant to host root) | Live | **Now**: confirm with a test, then fix |
| C15 | `repo merge --base` is not validated before `filepath.Join`. | **[V]** `renet/cmd/renet/repository_merge.go:98-103`; `repository_merge_threeway.go:31`. | Medium | Live | Now, with C14 |
| C16 | **Cross-repo route injection**: unprefixed Tier-2 middlewares and TLS options, last-wins merge; `rediacc.service_ip` not checked against the repo's /26. | **[V]** `renet/pkg/router/routes.go:186,388,488,542,548,644-646`; raw Docker API path **[I]**. | High on shared machines | Live | Now, with C1 |
| C17 | **Fix-approval chain unreachable**: the account server forwards to `/v1/ai/fix-approval`, which the executor does not serve; no client posts `/fix-approvals`. | **[V]** `private/account/src/routes/fix-approvals.ts:50,237`; route list in `packages/cli/src`. Failure mode **[I]**. | Medium | Latent | Program (F7) |
| C18 | **Strategy preconditions enforced nowhere** (`no-database-volumes` for S3b lives in a table read only by dead code). | **[V]** `packages/shared/src/advisory/strategies.ts:112,185-201`. | Medium | Latent | Program |
| C19 | **CLI bundle and renet disagree on the pointer format** (string against number); CLI fetches per-object `.sig` files renet's layout does not have; on-prem renet never points at the on-prem server. | **[V]** `packages/cli/src/services/server/bundle/models.ts:40-46,96-99`; `renet/pkg/models/bundle.go:6-13,83`; `renet/cmd/renet/models_units.go:36`. | Medium; blocks the air-gap promise | Latent | Foundation |
| C20 | **pkg/models has no freshness check and resets trust when `state.json` is deleted.** | **[V]** `renet/pkg/models/bundle.go:198-200`; `install.go:208-214`. | Medium | Latent | Foundation |
| C21 | **Secret digest is an unsalted 32-bit SHA-256 prefix**, visible to agents. | **[V]** `packages/cli/src/schema/fingerprint.ts:35-39,69`; `packages/cli/src/commands/repo-secret.ts:147`. | Medium | Live | Foundation (before F11 shows it) |
| C22 | **Egress fails open**: seed failure is a warning, effective policy becomes `open`; recreated cgroup unrestricted until the next apply; hosts mode accepts `0.0.0.0/0`. | **[V]** `renet/cmd/renet/repository_fork.go:545-548`; `renet/pkg/egress/policy.go:35-40,228`; `apply.go:162-165`. | High | Live | Now, with C12 |
| C23 | **`repo diff` skips managed names at any depth; merge only at top level.** | **[V]** `renet/pkg/repodiff/walk.go:33`; `renet/pkg/repomerge/merge.go:134-142`. | Medium | Live | Foundation |
| C24 | **Role and fork status come from tenant-writable sources** (`.rediacc.json`, container labels). | **[V]** `renet/cmd/renet/reporuntime_dispatch.go:433-443`; `renet/pkg/router/routes.go:242`. | Medium; High for the program | Program | Foundation |
| C25 | **TCP/UDP routes open as soon as a container starts**; no maintenance state for them. | **[V]** `renet/pkg/router/routes.go:351-395`. | High for the program | Program | Foundation |
| C26 | Three-way merge reads whole files into memory. | consult finding 2, `renet/pkg/repomerge/merge.go:55-70,168`; not re-read here. | Low | Live | Later |

On F10: the operator ruled the isolation fixes ship with the program. For C1, C12, C14, C16, C22 (tenant isolation), C2/C3 (data corruption), C8 (supply chain) and C11 (false safety claims in public docs) the exposure is independent of the program and exists today. Recommend reversing F10 for that list. See question Q5.

---

## D. Kubernetes / cluster parity

### D.1 What the cluster path is (facts)

- One namespace per repo, named by GUID (`renet/cmd/renet/reporuntime_dispatch.go:111-132`) **[V]**. The repo is a plain folder `<ds>/repos/<guid>/` with manifests, the Rediaccfile and one LUKS2 image per volume (`renet/cmd/renet/repository_fork_kube.go:41-45`) **[V]**. The datastore itself has no LUKS layer, so manifests and any state file there are unencrypted **[V]** (`renet/pkg/datastore/backend_local.go`, `backend_ceph.go:20,109-127`).
- Embedded k3s, one control node, one cluster per machine (`renet/pkg/kube/distro/k3s.go:131-170`, `renet/pkg/kube/sandbox.go:10-16`) **[V]**.
- `rdc cluster fork` and `rdc cluster rehearse` act on a **whole cluster**, Ceph-backed only; the per-repo fork is `rdc repo fork` on a kube repo (`packages/cli/src/services/cluster/cluster-fork.ts:119-124,146-314`; `repository_fork_kube.go:50-211`) **[V]**.
- `cluster rehearse` compares nothing: it waits for k3s `/readyz`, then discards. No result object, nothing signed, driven by the CLI, cannot run detached (`cluster-fork.ts:316-346,379-468`; `cluster-job.ts:34-48`) **[V]**. Live box B1 is open (PLAN-cluster-live-proofs.md:15,48).
- **Egress: none.** NetworkPolicies are ingress-only; "Egress stays open by design" (`renet/pkg/reporuntime/kube_templates.go:53-105`) **[V]**. `pkg/egress` is keyed on Docker repo cgroups and does not match pods **[I]**.
- **Freeze: refused** (`renet/cmd/renet/repository_freeze.go:155-156`) **[V]**. Commit, diff, merge, gc: hard-coded to the Docker image layout, no kube branch **[I]**, high confidence. Promote is refused (`packages/cli/src/commands/repo-promote.ts:93-94`) **[V]**.
- Routes: `{svc}--{ns}.{cluster}.{machine}.{base}`; kube Services get no Tier-2 label routes, and namespace and cluster are not author-controlled (`renet/pkg/router/routes.go:252-281`, `renet/pkg/kube/manifest.go:226-242`) **[V]**. So C1 has no direct cluster analogue for per-repo forks. A whole-cluster fork with `cluster_spans_machines: "true"` republishes the parent's host name **[I]**.
- Secrets: two Opaque Secrets from the same CLI transport; scrubbed on fork; not encrypted at rest in the control datastore **[I]**; readable by anyone with the admin kubeconfig (`kube_templates.go:176-223`, `renet/pkg/kube/distro/fork_remint.go:364-388`) **[V]**.
- **Every repo's Rediaccfile receives the k3s admin kubeconfig** (`reporuntime_dispatch.go:457-501`, `renet/pkg/reporuntime/kube.go:657-731`) **[V]**, and `kube apply` admits cluster-scoped kinds (`manifest.go:27-49,303`). A cluster is one trust domain. No per-repo RBAC, quota or runtime class.
- Canary: two Deployments on the same live data with a weighted Traefik service, undo by group snapshot (`packages/cli/src/commands/repo-release.ts:59-68,115-182`; `renet/pkg/router/canary.go:41-83`) **[V]**. Boxes C0, C4, C6, C8 open.
- CSI VolumeSnapshot and clone exist (reflink, syncfs first; `renet/pkg/kubecsi/controller.go:277-330`), box V1 open. No "restore point P" verb.
- zot pull-through cache exists but is not wired into `cluster create`; `--airgap-bundle` is accepted and ignored (`renet/pkg/kube/registry/zot.go:1-16`; `renet/cmd/renet/kube_install.go:32,51,76`) **[V]**. No image inventory reader.

### D.2 Ruling by ruling

Carries: **Yes** = works on cluster repos as built or with trivial change; **Adapt** = same idea, new mechanism to build; **No** = Docker-only as designed.

| Ruling | Carries | Cluster equivalent and gap | Handle |
|---|---|---|---|
| F1 machine-side rehearsal verb | Adapt | Per-repo kube fork exists; orchestration is CLI-driven, not detached; no result. Equivalent: a renet compound job on the control node, or an in-cluster Job with a scoped service account. | Later wave |
| F2 detection data placement | Yes | Same signed feed. Inventory from pod status `imageID` or the CRI; no reader exists. | Parity now (detection is read-only) |
| F3 diff-proven recipe, short stop, restore P | No | No commit, diff or restore verb; no stop that keeps the namespace (`repo down` deletes it). Equivalent: recipe = manifest diff + image digests + Jobs; P = CSI VolumeSnapshot set + stored manifests; stop = scale to zero; proof needs a diff over CSI volumes, which does not exist. | Later wave; depends on V1 and a restore verb |
| F4 exposure, compliance, malware checks | Adapt | Exposure check works on the route model; malware check on images works; package checks need a cache. | Exposure and image check now; rest later |
| F5 recorded recipe, no promote | Adapt | Manifests are already declarative, so the recipe is simpler. Promote is refused on kube anyway. | Later wave |
| F6 admin-signed policy to renet | Yes | renet on the control node verifies the same object. Weakened by the admin kubeconfig: a Rediaccfile can bypass renet's rules. | Parity now for verification; note the bypass |
| F7 program shape, change cases | Yes | Surface-level. | Parity now |
| F8 fork secrets, sealed forks | Adapt | Scrub on fork matches. "Egress none" and "no public route" have no mechanism: need egress NetworkPolicy (enforcement by k3s kube-router unproven) and a route opt-out. | Later wave |
| F9 AI-alone apply | No | None of the proofs exist; cluster ops always hold (DEC:45 R15); cluster verbs refused in agent sessions. | **Out of scope**, state it |
| F10 fork-isolation fixes | Adapt | Tier-2 guard not applicable. Cluster needs its own list: egress policy, CronJob suspension in forks, `cluster_spans_machines` clash, admin kubeconfig. | Own list, later wave |
| F11 Secrets tab | Yes | Same config map of secrets. | Parity now |
| F12 write-only | Adapt | UI rule carries. Any Rediaccfile or kubeconfig holder can read the Secret objects. | Parity for UI; document the limit |
| F13 late rollback by a person | Yes | Policy. | With F3 |
| F14 churn control run | No | Needs the diff. | With F3 |
| F15 foundation wave (named volumes, guard, freeze) | No | Named-volume diff is Docker's `.rediacc/docker/data`. On clusters each volume is already its own image, which makes a volume-scope diff easier to design. | Later wave |
| F16 secrets plan | Yes | Per-key fork policy maps to which keys the fork's Secret gets. | Parity now |
| F17 ladder S-A, S-D, S-E, S-H | Adapt | S-H works now (checklist + snapshot verbs). S-A needs F3. S-D and S-E need promote, refused on kube. Canary is a cluster-only extra rung the Docker ladder lacks. | S-H now; rest later |
| F18 animated popup | Yes | Needs a cluster variant of each story. | Parity now |
| F19 unattended rebuild | No | As F9. | Out of scope |
| F20 no read-only stand-in | Yes | n/a; `repo replicate` read replicas exist on clusters and are a different thing. | n/a |
| F21 data or internet, never both | No | Egress is open by design. Cache equivalent = zot (images) + a proxy Service; needs default-deny egress policy with an allow to the cache only. | Later wave |
| F22 refuse unknown host during apply | No | No per-namespace egress enforcement or denial log. | Later wave |
| F23 list outside effects | No | No observation source (no denied set, flow capture is Docker-side). | Later wave |
| F24 host auto-approval | No | Same. | Later wave |
| F25, F26 catalogue and sharing | Yes | Data is runtime-independent. | Parity now |
| F27 history inside the repo | Adapt | The repo folder travels with fork and clone, but it is **not encrypted** and the Rediaccfile has cluster-admin. The file needs sealing and cannot be trusted at all. | Decide placement in the cluster wave |
| F28 org-signed, repo-scoped approval | Yes | GUID = namespace name. | With F3 |
| F29 fork rules | Adapt | Rules 1-3, 6 carry (per-repo fork writes `is_fork`). Rule 4 (promote) n/a. Rule 7: no gc on kube; snapshots need their own retention. | With F3 |
| F30 no upgrade during failover | Yes | Policy; applies to `repo migrate` and cluster migrate. | Parity now |
| F31 approval lifetime | Yes | Policy. | With F3 |
| F32 coverage | Yes | Same matching; inventory via CRI or zot manifests. | With F2 |
| F33 schedule | Adapt | Daily scan: a renet timer on the control node works. No schedule timers exist for cluster ops. | Scan now; rest later |
| F34 known-bad lists, rehearsed bytes | Adapt | Digest pinning in manifests is natural; zot or Spegel as the byte source. | Image part now |
| F35 team-admin approver | Yes | Policy. | Parity now |
| D1 text-only carry | Adapt | Becomes "manifests and ConfigMaps only". | With F3 |
| D2 compare before reopening | No | Needs diff. | With F3 |
| D3 per-step commits | No | No commit. Per-step VolumeSnapshots are possible. | With F3 |
| D4 download cache | Adapt | zot exists, unwired; `--airgap-bundle` ignored. | Later wave |
| D5 reputation sources | Yes | Data. | Parity now |
| D6 early-end triggers | Yes | Policy. | With F3 |

Count: 13 Yes, 15 Adapt, 13 No. Of the Yes rows, most are policy or data; only about 8 are usable on a cluster repo with no new mechanism.

### D.3 Gaps where the design is Docker-only, and a proposal

| Gap | Proposal |
|---|---|
| Sealed rehearsal (egress, routes, schedulers) | Later wave "cluster isolation": default-deny egress NetworkPolicy for fork namespaces with a live enforcement proof, route opt-out, CronJob `suspend: true` and worker scale-down keyed on the `rediacc-role` ConfigMap. |
| Recipe proof and restore point | Later wave "cluster apply", after V1 and B1 close: manifest-diff recipe, CSI snapshot set as P, scale-to-zero stop, a `restore` verb. |
| Signed result, detached run | Same wave as Docker's machine signing key; make the result format runtime-neutral now so the cluster wave only adds a producer. |
| Trust boundary (admin kubeconfig in every Rediaccfile) | **Explicitly out of scope** for this program, but record it: no unattended or AI-driven change on cluster repos until per-repo RBAC exists. |
| Per-repo history file | Decide in the cluster wave; until then history for cluster repos lives in the machine journal only. |
| Air-gap | zot wiring and `--airgap-bundle` are owned by PLAN-cluster-live-proofs; depend on it, do not duplicate. |
| Canary | Offer as a cluster-only strategy in the change case once C4/C6/C8 close; it is already S5 in the catalogue. |
| Detection and inventory | **Parity now.** Reading image digests from pods is small and read-only, and it makes the daily scan uniform across both runtimes. |

Suggested rule for the program text: "Wave 1-N target Docker repos. Cluster repos get detection, findings, change cases, the Secrets tab and the person-run checklist (S-H) from the start. Rehearsal and apply on cluster repos are a named later wave, gated on the open cluster live boxes. Unattended applies on cluster repos are out of scope."

---

## E. Questions for the operator

Recommended option first. Each has one concrete example.

**Q1. What does "the AI applies alone" mean? (F9, F19)**
Example: Tuesday, a member asks the chat to update `redis:7.2.4` to `7.2.5` on repo `shop`. The rehearsal passes. On Sunday 02:00 nobody is online. Existing rulings say every production change waits for a team admin (PLAN:75, :128) and that unattended modes stay off until the lawyers review the consent text (LG2).
1. **Standing approval (recommended).** An org admin signs a rule once: "these repos may take same-major image updates that pass rehearsal, in this window, max pause N". The machine applies under that rule. New consent text, lawyer review before customers can switch it on.
2. As 1, but a team admin signs the rule for their team.
3. Keep F9 as ruled: no approver, any member's request can lead to an unattended apply.
4. No unattended applies; every apply needs a tap.

**Q2. Which image changes may run with nobody present?**
Example: the AI proposes `postgres:15.6` to `15.8`. It could equally propose `someone/postgres:15.8`, or `15.9` published 40 minutes ago, or `17.0`.
1. **Same registry and name, target version named by the signed feed or catalogue, same major line, published at least N days ago (admin may shorten for actively exploited flaws) (recommended).**
2. As 1, plus major-version rebuilds from a signed playbook (F19 as ruled).
3. Any tag or digest change (F9 as ruled).

**Q3. How long is an approval valid? (F31 against F30 and F33)**
Example: your window is Sunday 02:00-04:00. A team admin approves on Monday. With a fixed 24 h the approval is dead on Tuesday and the Sunday apply cannot run.
1. **Until the end of the next allowed window, at most 7 days, and it ends early on apply failure, changed files or revocation (recommended).**
2. Fixed 24 h; the approver must tap within a day of the window.
3. Admin-set number of days.

**Q4. How does the machine know an approval is real? (F28, F35, F6)**
Example: a team admin taps their passkey. Today the account server checks the tap and tells the machine "approved". If the account server were compromised it could say "approved" without any tap. Team admins cannot use the org admin's signing key.
1. **The org admin signs a list of each team's approver passkeys; the machine checks the tap itself (recommended).** Adding or removing an approver needs an org admin.
2. Only org admins and owners approve production changes; they sign with the org key.
3. The machine trusts the account server for approvals. Simplest; a compromised server can approve changes.

**Q5. Ship the live security defects now, ahead of the program? (reverses F10 for a named list)**
Example: today a fork whose compose file carries a router rule for `shop.example.com` can claim production's host name (C1); a "sealed" fork can still resolve DNS (C12); `repo merge --resolve` can copy database files and may write host files through a symlink (C3, C14); the CLI updater trusts a hash from the same server as the binary (C8).
1. **Yes: C1, C2/C3, C8, C11, C12, C14-C16, C22 as security fixes now; the rest in the foundation wave (recommended).**
2. Only the tenant-isolation ones now (C1, C12, C14, C16, C22).
3. Keep F10: everything with the program.

**Q6. Unknown hosts during a rehearsal (F24 against F21)**
Example: the practice copy of `shop` holds `.env` with the payment key. A tool contacts `cdn-pkg-mirror.net`, which is in no list. F24 lets it through with a small upload allowance. The key is 40 characters.
1. **Unknown hosts are reachable only from a download step that has no customer data mounted; the copy with data never reaches them (recommended).**
2. F24 as ruled, plus a daily limit per repo across all rehearsals, and hosts auto-approved in a rehearsal never widen what production may reach.
3. F24 as ruled.
4. Unknown hosts always wait for a person.

**Q7. Where does the AI's trial-and-error loop run, and who pays? (F1, F33)**
Example: finding the right upgrade for GitLab takes the AI 40 minutes of trying on copies. The model runs in the cloud executor; a free org has 15 minutes a day; "no executor time" is true only for replaying a known recipe.
1. **Two verbs (recommended).** "Rehearse" = one machine job from a fixed change description, free, schedulable. "Experiment" = the AI loop, a normal chat session after a person's click, on the member's provider and the org's executor budget.
2. As 1, and free orgs get experiment only through the CLI.
3. Move the AI loop onto the machine (reverses R48; needs a model and keys on the machine).

**Q8. Production secrets during an apply with nobody online**
Example: the 02:00 apply must restart `shop`'s containers. Its secrets come from the CLI or browser at deploy time; neither is there.
1. **Unattended applies require the org owner's existing "machine key" opt-in (secrets sealed to that machine), with its consent text; without it the apply waits for a person (recommended).**
2. Use the 8-24 h unattended window (executor holds the key); applies only inside it.
3. Unattended applies only for repos with no config-managed secrets.

**Q9. Scope for Kubernetes cluster repos**
Example: `shop` runs in a cluster namespace. There is no sealed egress, no freeze, no commit or diff there, and every repo's Rediaccfile has full cluster rights.
1. **Detection, findings, change cases, Secrets tab and the person-run checklist from the start; rehearsal and apply in a named later wave after the open cluster proofs; unattended applies out of scope (recommended).**
2. Full parity inside this program (roughly doubles the build).
3. Docker only; cluster repos not mentioned.

**Q10. Language packages (F32)**
Example: the scan reports 212 npm findings inside the `nextcloud` image. None can be fixed by changing a tag; only the vendor can. The scanner that reads those files does not exist yet and would run as root over tenant files every day.
1. **Phase it: OS packages and end-of-life first; RHEL family second; language packages third, report-only, in a sandboxed scanner (recommended).**
2. All four in the first detection wave (F32 as ruled).
3. OS packages and end-of-life only.

**Q11. "Write-only" secrets and the "copy" policy (F12, F8, S-D)**
Example: the owner marks `STRIPE_KEY` as "copy". A rehearsal copy gets the real key; anyone with a shell there, including the AI, can print it. And when a person runs a vendor installer on a copy that will become production (S-D), the copy has no secrets and cannot reach the licence server.
1. **"Copy" only for person-run work sessions by the owner, never for AI sessions or auto-approved hosts; S-D work sessions get a named, logged, per-run exception for secrets and listed hosts; licence-bound work without that goes to the checklist (recommended).**
2. Remove "copy"; test values or placeholders only; S-D never has real secrets.
3. Keep F8 as ruled.

**Q12. History inside the repository (F27) as compliance evidence**
Example: the app in `shop` is compromised and deletes last month's upgrade records from the history file inside its own repository. Nothing notices.
1. **Keep the file for portability, hide it from containers, chain the entries, and keep the chain head outside the repository; compliance exports come from the verified chain (recommended).**
2. Keep F27 as ruled; evidence is best-effort.
3. Store history in the config under the org key only (needs a client present to write).

---

## F. Not settled by this review

1. Live behaviour of C1 (which router Traefik serves) and C14 (symlink write as root). Both need a test on a bench machine.
2. How env-mode secrets reach an autostart repo after a reboot. It decides Q8.
3. Whether k3s defaults enforce NetworkPolicy in this install.
4. Whether pull, migrate and restore preserve the repository GUID.
5. Reduced sizes of the language and RHEL shards (only raw sizes were measured).
6. Whether the eBPF cross-repo block covers fork-to-parent and fork-to-host-address traffic.
