# 02. Decisions

The operator rulings of the discovery session (F1 to F42), the lead defaults standing unless vetoed (D1 to D6) and the intake rulings (I1 to I8), binding on every plan of this program. Source: `package/DECISIONS.md`, with the reconciled wording of `package/02-review-r4.md` section 3 (c) where the operator adopted it. Each line keeps its id and its `ASKED:` stamp; the text is the current wording, shortened where the repo's prose rules require it. Plans cite a ruling by id and do not restate it.

Later entries supersede earlier ones. A superseded ruling stays listed and names the id that replaced it. The intermediate `-pending` and `-direction` lines of the source are history and are not repeated here; the final ruling with the same number settles each.

## Program shape and sequencing

- **F7** (ASKED:2026-12-07, round 3): a new program folder covers detection, the machine rehearsal verb, recipes, policy, checks and surfaces, building on the landed advisory pieces of PLAN-ai-security-fixes-mobile; advisory cases generalise into change cases (upgrade, security fix, maintenance); the program owns wiring the fix flow (`composeFixPrompt`, the `fix` context, FX4).
- **F10** (ASKED:2026-12-07, round 4): superseded by F10'.
- **F10'** (ASKED:2026-12-07, final batch 1): the reviewed security plan ships AHEAD of the program: S1 merge path confinement, S3 egress seal, S2a route hardening, S2b domain-claim record (report-only), S4 merge database refusal, S7 namespace-scoped cluster credential, N1 autostart-without-secrets fix; S5 signed CLI updates as its own parallel plan; S6 docs fixes alongside.
- **F15** (ASKED:2026-12-07, round 6): no interim human-approval rule for named volumes; named-volume coverage in `repo diff` and the other ground-preparing fixes (merge database guard, data-versus-config path classification, freeze semantics) form a foundation wave that lands before rehearsal and apply.
- **F16** (ASKED:2026-12-07, round 6): the Secrets tab, the write-only rule, per-key audit and the per-key fork policy are their own plan inside the program, landing early, coordinated with PLAN-sma-secrets and the config-editor plans.
- **F40** (ASKED:2026-12-07, batch 3): cluster detection in the foundation wave; cluster rollout rehearsal in the SAME wave as Docker rehearsal, as its own plan, and it must never slip behind Docker; approved cluster apply one wave later; unattended cluster applies out of scope.

## Detection

- **F2** (ASKED:2026-12-07, round 2): detection data lives on data.rediacc.com (R2 `rediacc-public-data`) under `vulndb/`, signed with renet's `pkg/models` scheme and its own key; machines fetch only shards for their images' OS releases and cache the last good copy; the on-prem account server serves `/vulndb/` and the offline bundle carries a snapshot; no vectors for matching, a BM25 search kind plus a structured image-findings tool. Reconciled addition: the feed carries a signed date, stale data shows "detection data stale", and feed keys are per purpose.
- **F32** (ASKED:2026-12-07, round 13): coverage of all four: OS packages for Debian, Ubuntu and Alpine; the RHEL family (Alma, Rocky, RHEL); language packages inside images (npm, PyPI, Composer, Maven, Go modules); end-of-life bases and app versions from the signed catalogue (endoflife.date MIT plus the Rediacc template list). Phased: OS and end-of-life first, RHEL second, language packages third and report-only.
- **F33** (ASKED:2026-12-07, round 13): daily detection scan on the machine after the signed feed updates; rehearsals on demand only (a person or the AI chat asks); production applies only in the admin's window; admin-changeable on the org settings page.
- **F34** (ASKED:2026-12-07, round 13): known-bad lists by hash and name (signed, licence-checked, for example OSV malicious-packages) for new images and every downloaded package; hashes recorded; production uses exactly the rehearsed bytes; optional minimum release age.
- **F4** (ASKED:2026-12-07, batch 1): exposure check after an upgrade, compliance evidence and the malware or package check are all in scope, each switchable on the org admin configuration in `private/account`.

## Rehearsal

- **F1** (ASKED:2026-12-07, batch 1): a fork rehearsal (fork, upgrade, health and tests, compare, discard) runs ON THE MACHINE as one renet verb, a detached machine job; scheduled runs need no browser and no executor time; air-gapped identical; AI, CLI and web start it and read the result. Reconciled wording F1' and F1a below.
- **F3** (ASKED:2026-12-07, round 4): diff-proven recipe applied under a short stop: commit production as base B; the AI loops on throwaway forks of B; renet derives the recipe from diff(B to fork) on config paths, image digests and migration commands; renet alone replays it on a fresh fork until the diff matches, which measures the pause; images pre-pulled; short stop: commit rollback point P, write config, start, run commands, health, compare with the rehearsal diff; any failure restores P losslessly. Promote is the human-approved exit for non-recipe changes. Image-level merge on production and route switching are rejected.
- **F5** (ASKED:2026-12-07, round 2): a recorded upgrade recipe (image tags, compose and config diff, app migration commands) made on the fork, bound to the rehearsal by hash, replayed by the machine verb on production behind a snapshot; no promote by default.
- **F14** (ASKED:2026-12-07, round 6): a control run (same steps, no upgrade) measures churn per repo once and caches it, plus signed lists: Rediacc release patterns, org-admin patterns, patterns in a Rediaccfile unchanged since base; an AI-proposed pattern needs a person.
- **F20** (ASKED:2026-12-07, round 8): the read-only stand-in (S-C) is REJECTED: a read-only fork's writes vanish at stop, an audit hole.
- **F27** (ASKED:2026-12-07, round 11): per repo, not per machine: rehearsal history, observations, recipes and results travel with the repo in `.rediacc/rehearsal/`. Authority part superseded by F27''.
- **F27''** (ASKED:2026-12-07, batch 3): the in-repo history file is a convenience copy with no authority; the record is the org's existing hash-chained audit log, fed by machine reports with an offline spool.
- **F29** (ASKED:2026-12-07, round 12): seven fork rules: (1) a fork inherits the history file at fork time, marked as fork; (2) rehearsal forks never write their own copy, renet records results into the repo being rehearsed; (3) long-lived forks keep their own marked history; (4) on swap or promote renet copies old production's recent entries into the new production's file; (5) a machine journal mirror, restored after any rollback; (6) a fork never uses an inherited approval; (7) machine-made safety copies carry a keep-until mark so repo gc cannot delete them.

## Apply and strategies

- **F9** (ASKED:2026-12-07, round 4): superseded by F9'/F19'.
- **F19** (ASKED:2026-12-07, round 8): superseded by F9'/F19'.
- **F9'/F19'** (ASKED:2026-12-07, final batch 1): a standing approval signed once by an ORG ADMIN names repos, same image name, same major line, minimum image age, window and maximum pause; the machine applies under it; no AI model runs at apply time; database rebuilds need a tap unless the rule names them. Reconciled detail: only tag or digest changes of an existing service's image, same registry and repository name, a tag that does not parse as a version needs a tap, off by default with its own consent text; a signed-playbook rebuild runs only when the rule names the rebuild class and a live proof exists for that engine and version pair, with rehearsal time times margin inside the max pause and a hard limit that restores P.
- **F13** (ASKED:2026-12-07, round 5): after production reopened, restoring the rollback point is a person's decision with the write gap shown; the AI raises it in the change case's chat and offers fix-forward or a new rehearsal.
- **F17** (ASKED:2026-12-07, round 10): non-recipe strategies: S-A (rebuild during a planned closure), S-D (close, work on a copy, swap), S-H (hand to a person with a checklist), S-E (swap only if nothing changed) only for apps without a database by exact file comparison; S-B only as a check that the vendor's own preparation finished; no S-C, S-F, S-G; ladder recipe, S-A, S-E, S-D, S-H.
- **F18** (ASKED:2026-12-07, round 7): strategy choices are explained with a small popup with animations showing what each strategy does, its risks, advantages and disadvantages; reuses the run-animations program.
- **F22** (ASKED:2026-12-07, round 9): an unknown host during an autonomous apply refuses, fails the step and restores P; needs a new ability to restrict a grand repo's egress for the apply window.
- **F23** (ASKED:2026-12-07, round 9): the rehearsal lists every outside effect the production apply will cause (licence, mail, webhooks) before approval; an unattended apply proceeds only if the list is empty or every item is admin-signed allowed.
- **F30** (ASKED:2026-12-07, round 12): no upgrade during a failover or restore: restore the same version first; the approved upgrade stays valid for the next allowed window; a person may combine them in named exceptions.
- **F38** (ASKED:2026-12-07, batch 3): one shared reserve `max(10 GiB, 10% of the pool)` enforced by fork, commit, create, expand, auto-grow and rehearsals; rehearsals abort below it; health warns relative to it; machine-made copies skipped by backups except the rollback point; capped per repo; short-lived copies under the parent's licence.

## Secrets

- **F8** (ASKED:2026-12-07, round 5): superseded by F8'.
- **F8'** (ASKED:2026-12-07, after review round 5): seal by EFFECTS: on-disk credentials are present in forks (block copy); sealed means egress none after pull, no public route, schedulers, mailers, queue workers and webhook senders parked from renet state, downloads only through the cache under F24'' limits, deleted at job end, skipped by backups, no CRIU dump. Managed (`rdc repo secret`) secrets stay opt-in per key, none by default, with placeholder or admin test values. Prerequisites before any rehearsal ships: the S3 egress fix, the cross-repo loopback proof, dual-use hosts (object storage, Git hosts) off the download list until protocol-aware caches exist. The docs sentence "a fork starts with no API keys" goes. Operator words: "if it's on disk then even forks can access".
- **F11** (ASKED:2026-12-07, round 5): a "Secrets" tab on the repo detail page: key, mode, last changed, used-by, repo and fork switch, add and rotate dialogs running `repo secret` through the executor (values never touch the server), per-key audit events; later `.env` import and per-key history. Reconciled: audit events carry the key name and a change counter, never a value or digest.
- **F12** (ASKED:2026-12-07, round 5): superseded by the reconciled wording F12'.
- **F12'** (review r4, adopted with F11): repo secret values are not shown after set in any Rediacc surface (`config edit --reveal`, `--dump --reveal`, the web reveal); set or rotate to change. A display and audit rule: a member who can open the config holds the plaintext in their own client.
- **F36** (ASKED:2026-12-07, batch 3): on-disk credentials need nothing extra; for `rdc repo secret` secrets the admin opts in per repo to seal them to the machine key; renet re-injects them at boot, after backups and prunes, and during applies, which also fixes N1; revoke deletes them.

## Outside calls and host knowledge

- **F21** (ASKED:2026-12-07, round 9): the rehearsal fork stays sealed; a machine download cache with no repo data fetches for it; every name a tool tried is recorded per step; licence, mail, payment and webhooks are never reachable from a fork; the air-gapped cache is pre-filled from the offline bundle. Principle: data or internet, never both.
- **F24** (ASKED:2026-12-07, round 11): superseded by F24''.
- **F24''** (ASKED:2026-12-07, final batch 2): catalogue hosts allowed; unknown hosts allowed with the smallest allowance (per-connection upload cap plus a total upload budget per rehearsal; over budget stops the rehearsal); threat-list hosts blocked; licence, mail, payment and webhook classes never; stale reputation data holds unknown hosts for a person; plus daily limits per repo; a host reached in rehearsal never widens production; AI-written commands may not reach unknown hosts; the residual leak is stated in the docs.
- **F25** (ASKED:2026-12-07, round 11): public catalogue and reputation data signed, not encrypted; customer observations sealed at rest.
- **F26** (ASKED:2026-12-07, round 11): no automatic cross-customer sharing; the catalogue grows from Rediacc's own template test runs plus customer-chosen single-host suggestions reviewed by Rediacc.

## Approvals, policy and governance

- **F6** (ASKED:2026-12-07, round 3): saving an org setting signs it with the org admin's key unlocked in the browser; renet fetches, verifies and caches the last valid copy for offline use; a compromised account server can block updates, never loosen limits. Carrier settled by I5; signer detail by F28'/F35'/F6'.
- **F28** (ASKED:2026-12-07, round 12): an approval is org-signed and repo-scoped (org, repo GUID, recipe hash, expiry), valid on any org machine without a new rehearsal; the recipe is self-contained; the pause is carried as an estimate scaled by a quick speed test, with the F19 hard limit as the real protection; unattended changes are replayed on the new machine first.
- **F28'/F35'/F6'** (ASKED:2026-12-07, final batch 1): per-approver approval credential, confirmed once by an org admin; the machine verifies the signature itself and does not trust the account server. Key mechanism replaced by I1.
- **F31** (ASKED:2026-12-07, round 12): superseded by F31'.
- **F31'** (ASKED:2026-12-07, batch 3): approvals last 24 h or to the end of the next allowed window if later, at most 7 days; early end on apply failure, starting-point mismatch or revocation.
- **F35** (ASKED:2026-12-07, round 13): the approver is a team admin of the repo's team (passkey tap on the approval page or in the change case chat). Reconciled F35': or an org owner or admin; team membership checked by the server.

## Tiers and legal

- **F39** (ASKED:2026-12-07, batch 3): option D: a customer-controlled maintenance policy for paid business orgs: off by default, explicit admin scope and preview, notice before each run, one-click postpone, pause and revoke, data-loss steps never pre-approved, a short feature acknowledgement recorded as a `standing-approval` consent kind; early access under a signed addendum while a narrow counsel review (Estonia first, US wording) runs; general availability after it; never market "lossless".
- **F41** (ASKED:2026-12-07, batch 3): detection, rehearsal and approved applies on every plan; standing approvals from PROFESSIONAL; compliance evidence export on BUSINESS and ENTERPRISE.
- **F42** (ASKED:2026-12-07, batch 3): counsel proposes a business-customer liability cap with a minimum floor and a higher super-cap for data-protection and security breaches, mandatory carve-outs kept (intent, gross negligence, personal injury, product liability), the "loss of data" exclusion narrowed into the capped regime, shipped as the next Terms version through the versioned legal flow (material, 30 days). Revises the 2026-12-01 "no amount anywhere" ruling (PLAN-ai-security-fixes-mobile E5, LG3).

## Reconciled wording carried by the plans

From `package/02-review-r4.md` section 3 (c); the operator answered the final questions on this package, and the plans cite these ids.

- **F1'**: a rehearsal is one renet verb run as a detached machine job from a declarative change description; it needs no browser, executor or model; its result is a file on the machine, read over the pinned SSH channel and reported to the org's audit log.
- **F1a**: an experiment is the AI working interactively on a throwaway fork to find the change description, an ordinary chat session started by a person, run in the executor and counted against the org's executor budget; job completion posts a deterministic message with no model call.
- **F37**: rehearsal forks and machine-made commits never carry CRIU dumps; a repo with an exclusive device grant is not rehearsed beside production; a shared grant is lent to the rehearsal fork and withdrawn at discard.
- **F33'**: rehearsals may also run automatically for changes a standing approval covers; experiments stay on demand only.

## Lead defaults (standing unless vetoed)

- **D1**: a recipe carries only text files on config paths under a size cap; binary config needs a person; everything else goes through a command or an image.
- **D2**: before production reopens, the apply's diff is compared with the rehearsal's prediction; a mismatch rolls back, counted in the pause.
- **D3**: per-step commits are kept with the result for the retention period as evidence, following the keep-until mark.
- **D4**: download cache: name-based pass-through proxy plus an image mirror first, protocol-aware caches later.
- **D5**: reputation sources are the catalogue, the class table and licence-clear lists; "unknown" replaces a domain-age rule; no commercial feed now.
- **D6**: approval early-end triggers (apply failure, starting-point mismatch, admin revocation) apply in addition to the expiry.

## Intake rulings

- **I1** (ASKED:2026-12-07T13:24Z): reuse the existing approval passkey (PLAN-config-unlock-security A2, A4); renet verifies the WebAuthn assertion against an org-admin-signed approver credential list, one admin signature per new approver; the server only transports. Replaces the r4 browser signing key.
- **I2** (ASKED:2026-12-07T13:24Z): supersede PLAN-ai-security-fixes-mobile RV5 (replaced by the hard merge database refusal, no override), PLAN-sma-chat-loop CL14 (fix wiring owned by this program), and PLAN-ai-security-fixes-mobile LG3 as revised by the new Terms version (F42); correction lines written and owners told.
- **I3** (ASKED:2026-12-07T13:24Z): one keep-until mark, which also means skip-backup, built in this program's foundation; PLAN-sma-guardrails GR13 uses it.
- **I4** (ASKED:2026-12-07T13:24Z): the four corrected security docs pages ship in all 13 locales inside the security plan, an exception to small-model-ai L1 c for false security claims.
- **I5** (ASKED:2026-12-07T13:26Z): the foundation builds the signed org policy object (serial, expiry, admin signature, verified offline by renet); PLAN-cli-approval-tap AP13 carries its setting inside it.
- **I6** (ASKED:2026-12-07T13:24Z, confirmed later the same session): new signatures (vulndb, CLI update manifest, approvals verified by renet, the signed org policy object) are built only on the post-quantum scheme; those boxes depend on PLAN-post-quantum.md#PQ2.
- **I7** (ASKED:2026-12-07T13:30Z): loosening a maintenance policy needs a second admin's approval when the org has 2 or more admins (PLAN-org-security-levels governance rule); a single-admin org loosens alone, audited; tightening applies at once.
- **I8** (ASKED:2026-12-07, intake): every program plan header reads `Depends-On: no-dep`; all edges are box-level `Depends on:` clauses naming exact boxes, program and external; plans are promoted in wave order, one plan per PR; box ids carry no hyphen (FS1, FSV1, FSL1) so the parser can reference them; `LP-<target>` boxes follow the live-proof rule.

## Inherited repo rules

- **One plan per PR** (CLAUDE.md rule 2): a plan rides exactly one PR, and the Stop hook blocks only on the live PR's plan set.
- **Box-level edges** (I8, `.claude/hooks/stop/wl_plandeps.py`): a `Depends on:` clause is a comma list ending in a period, labels in the next sentence; nobody reorders Promoted by hand.
- **Translation rules from small-model-ai**: R1 (all 13 locales delivered, after the English settles), R2 (no pending-translation state on a branch), R7 (AI-facing text is English-only and never translated), L1 (three kinds of text: AI-facing text English-only; stable UI strings ship with all 13 locales inside the plan that adds them; docs and www prose wait for the single translation wave, with I4 as this program's exception).
- **Public repo rule** (small-model-ai L2 a): plans and context carry defect ids, `file:line` and the fix, never trigger-level detail of an unfixed hole.
- **Clean break** (CLAUDE.md rule 2): no migration commands, deprecation windows, fallbacks or dual paths for behaviour nobody depends on.
