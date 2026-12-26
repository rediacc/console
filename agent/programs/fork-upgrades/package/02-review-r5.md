# Fork-based upgrades: consultation, round 5 (2026-12-07): on-disk credentials in forks

Scope: the operator's proposed relaxation of F8 ("if it's on disk, then even forks can access it"), after the hostinger inspection, F36, F38 and F39. Read-only; no new code was read for this round. Evidence marks refer to earlier rounds: **[r1]**, **[r2]**, **[r4]** = verified there at the cited lines; **[I]** = inferred.

---

## 1. Is the relaxation sound?

**Yes. It is not a relaxation of the system, only of the wording.** A fork is a block-level copy of the whole image. Whatever is on the repository's disk is in the fork, and no ruling ever changed that. F8 described a seal ("no config secrets") that held for a kind of secret hostinger's eleven repos do not use at all. The operator's sentence states what is true today.

Two further points support it:
- The fork already holds production's data: customer records, password hashes, session tables, mail. For most applications that is more sensitive than the API keys beside it.
- A rehearsal with the on-disk credentials removed would prove less. Most apps will not start without their database password, and that password is in the same `.env`.

**What "sealed" must then mean.** The seal moves from *what the fork holds* to *what the fork can do*. A sealed rehearsal fork is one that:

1. has **egress none** once its images are pulled, with the loopback and fail-open holes closed (security plan S3);
2. has **no public route** (health over loopback only);
3. has **schedulers, mailers, queue workers and webhook senders parked by the platform**, from renet's own state, not from a file the fork can edit;
4. reaches the outside only through the **download cache**, under the **F24'' limits**;
5. can never reach the side-effect classes: licence, mail, payment, webhooks (F21);
6. is **deleted when the job ends**, is **skipped by backups**, carries **no CRIU dump** (F37, F38);
7. keeps its contents **out of artefacts and transcripts** (section 2.2).

Points 1-5 were already ruled. The change is that they are now the *whole* seal, so each one must hold without help. Before, "the fork has no secrets anyway" was the comfort behind a leaky egress rule; that comfort is gone. S3 moves from "security fix" to "the thing the product promise rests on".

One wording consequence: the docs sentence that a fork "starts with no API keys, no database passwords, no Stripe tokens" (`packages/www/src/content/docs/en/tutorial-forking.mdx:83`, r1 C11) must go. The honest sentence is: "a fork holds everything production holds on disk; a rehearsal fork cannot use it to reach anything outside".

---

## 2. Risks that remain specific to credentials

### 2.1 External shared state

A credential matters only where it can be presented. With egress none it can be presented nowhere. The gaps are the places where the fork is deliberately let out.

| Path | Risk | Control |
|---|---|---|
| **A credential's host is also a catalogue host.** Object storage is the main case: the same provider endpoints serve package downloads and the customer's own bucket. Git hosts and container registries are the same (download and push on one host). | The fork uses its real S3 key or deploy token through the cache and writes to production's bucket or repository. | The cache is **download-only by method and by size**: no PUT, POST, DELETE or push verbs to class 2 hosts, and it **never forwards the fork's own `Authorization` header or signed query**; it fetches anonymously or with its own configured mirror credentials. A request that needs the fork's credential is by definition not a package download. D4's first step (name-based pass-through over TLS) cannot see methods or headers, so in that step **dual-use hosts are not in the allow-list at all**; they wait for the protocol-aware caches. |
| **Today's `registry` egress mode** allows by address, and the list includes a generic object-storage endpoint (`private/renet/pkg/egress/policy.go:101-120`) **[r1]**. | During the pull phase a fork with credentials could reach a bucket. | Pull with no containers running (pull in the daemon, then switch to none before first start), as consult 2.2 item 3 already says. Make it a rule, not a suggestion. |
| **F24'' unknown hosts** | A small allowance is enough to send a key. | Already accepted with the residual stated. With credentials now acknowledged in the fork, the doc statement must say so plainly. |
| **Internal services on the same machine** (another repo's database, a shared Redis) | The fork's credentials are valid there; no internet needed. | Cross-repo loopback isolation proof (consult 2.2 item 6; still unverified **[r1]**). This is now a required test, not a nice-to-have. |
| **On clusters** | Cluster repos have no egress control at all **[r2]**; credentials in a volume travel with the fork and work. | Unchanged: no rehearsal on clusters before the egress-deny policy and S7. |

A credential copied to a fork is also **not revocable separately**. If a rehearsal fork leaks, the customer rotates production's key. That is the real cost of the on-disk pattern and should be in the docs.

### 2.2 Credentials surfacing in artefacts

| Artefact | Exposure | Control |
|---|---|---|
| Recipe | Carries the "after" content of changed config files (F28, consult 9.2). A changed `.env` would be carried in full. | A changed secret-bearing file always needs a person (consult 1.10.6); the recipe stores it only inside the repository; the approval summary shows key names, never values. |
| `repo diff --content` | Prints file text with no redaction **[r1]**. | Redact known secret files and secret-shaped values before any output leaves the machine; applies to CLI, web and AI alike. Foundation wave. |
| Step commits, B, R, P | Full copies with credentials. | Keep-until, do-not-back-up, cap per repo (F38). Nothing new. |
| Rehearsal logs and result | Apps print connection strings on failure. | The result carries codes and counts; raw logs stay on the machine; anything shown passes the redactor. |
| Audit log on the account server | Must stay codes and hashes (PLAN-ai-security-fixes-mobile:76). | Unchanged. |
| AI experiment chat | The model, the provider and the stored transcript. | Section 2.3. |

### 2.3 The AI experiment session

R20 puts one redactor at the tool-output fence for every provider (small-model-ai 02-decisions.md:61) **[r1]**. That covers what a command prints. It does not stop the AI from *using* a credential it never sees (running a tool that reads `.env`), and it is pattern-based, so an unusual secret format passes. So:

- R20 applies to every tool result from a fork, with `.env`-style files and compose `environment:` blocks treated as secret-bearing by path, not only by pattern.
- The experiment fork is sealed like a rehearsal fork (points 1-5). The AI then holds credentials it cannot present anywhere. That is the control that matters; redaction is the second line.
- F24'' already denies unknown hosts to AI-written commands. Keep it.
- A person's work session (F17') is different: a person may see the files, as they can on production.

---

## 3. Should `rdc repo secret` secrets follow the same rule?

**No. Keep F8's per-key policy, none by default.** Reasons:

1. **The two kinds are different promises.** On-disk credentials are in a fork because of physics. A config-managed secret is in a fork only if Rediacc puts it there. Someone who moved a key out of `.env` into `rdc repo secret` did so to get that separation; copying by default would silently undo their choice.
2. **It costs nothing in the common case.** hostinger uses no config secrets, so the stronger default changes nothing there. Where they are used and the app will not start, placeholders and per-key test values already exist (F8').
3. **It gives customers an upgrade path.** "Move the payment key to a managed secret and it never enters a rehearsal" is a clear, sellable hardening step. With copy-by-default there is no such step.
4. **F36 just made managed secrets machine-sealed by opt-in.** Delivering them to forks by default would widen what that opt-in means.

Consistency is restored by wording, not by behaviour: **"A fork holds what is on the repository's disk. Managed secrets are not on disk and are not given to forks unless you say so per key."**

One real inconsistency to fix: cluster forks scrub injected Secrets **[r2]** but copy volume contents, which is the same split, so the rule already matches there.

---

## 4. Options for the operator (recommended first)

**Q. On-disk credentials are in every fork. What is the rule?**
Why it matters: F8 promised a seal that the common case never had. The rule decides what Rediacc may claim about rehearsal forks and what must be built before the claim is true.

1. **Seal by effects; managed secrets stay opt-in (recommended).** A rehearsal fork holds whatever production holds on disk. It is sealed by what it can do: no egress after the pull, no public route, schedulers and mail parked, download-only cache that never forwards the fork's credentials, F24'' limits, no backup, deleted at the end. Managed secrets keep F8's per-key policy, none by default. Diff and log output is redacted before it leaves the machine.
   *Example:* `mautic` keeps `MAILER_DSN` and the database password in `.env`. Its rehearsal fork starts normally with both. The mail queue worker is parked and port 587 is unreachable, so no mail goes out. If the owner later moves `STRIPE_KEY` to a managed secret, that key is simply absent from rehearsals.

2. **Seal by effects; managed secrets copied by default too.** One rule for everything: a rehearsal fork is a full working copy. Per-key "exclude" replaces per-key "copy".
   *Example:* as above, but `STRIPE_KEY` as a managed secret is also present in the fork unless the owner excludes it. Simpler to explain; loses the hardening step and needs F36's machine sealing for every rehearsal of a repo with managed secrets.

3. **Scrub known secret files in rehearsal forks.** renet blanks `.env`-style files and known config paths in the fork before first start; placeholders where the app needs a value.
   *Example:* `mautic`'s fork starts with an empty `MAILER_DSN` and a placeholder database password, so the app cannot open its own database and the rehearsal fails or proves nothing. Not recommended: it breaks the common case, cannot find credentials inside application config or the database itself, and gives a false sense of a seal.

Under option 1 or 2, three items become mandatory before any rehearsal ships, and should be named in the ruling: S3 (egress none really is none), the cross-repo loopback proof, and "dual-use hosts are not reachable from a fork until the cache can refuse uploads and strip credentials".
