# fork-upgrades

Fork-based experimental upgrades and fixes for what Rediacc already runs. The machine detects outdated and vulnerable images from a signed feed it reads offline. A rehearsal runs on throwaway forks as one machine job, with no browser, executor or model in the loop. The change found there becomes a diff-proven recipe that renet alone replays until the diff matches. Production takes the recipe under a short stop behind a rollback point that restores losslessly on any failure. Approvals are passkey assertions the machine verifies itself, and an org admin may sign standing approvals for narrow image-tag changes. Around that core sit a repo secrets tab with write-only values, the security fixes that ship first, and cluster parity for rehearsal and tapped applies.

Planned 2026-12-07 on branch `1121-1` in `/home/developer/console`, lead session `164e0358`. Operator approval came through the discovery rulings F1 to F42 and the /intake rulings I1 to I8 (ASKED:2026-12-07T13:24Z to 13:30Z), recorded in `02-decisions.md`. Discovery inputs live in `package/`: the brief `PROMPT.md`, the ruling log `DECISIONS.md`, the design consult `01-design-consult.md`, review rounds `02-review-r1.md` to `02-review-r5.md` and the legal research `03-legal-research.md`. The split into plans is `/home/developer/rag-probe/discovery/fork-upgrades/04-program-split.md`. Fourteen plans under `agent/plans/PLAN-fu-*.md`, 155 boxes.

## Read order

1. `02-decisions.md`: every ruling F1 to F42, the lead defaults D1 to D6 and the intake rulings I1 to I8 in their current wording, with superseded entries marked. Binding; plans cite by id and do not restate.
2. `01-verified-context.md`: the tree as measured, with `file:line`, the claims that did not hold, and the tests still owed on bench or a live machine. Each citation is a hypothesis a writer re-reads before relying on it.
3. `03-legal.md`: the early-access addendum and acknowledgement elements, written by PLAN-fu-legal box FL2 once counsel answers (FL1). Until then the source is `package/03-legal-research.md`.
4. `04-execution-guide.md`: the PR map, the waves, the file-collision order, the cross-program coordination boxes, the dependency mechanics, gates per change kind and the definition of done.
5. `CHECKLIST.md`: one line per plan, ticked only after every box of the plan is ticked with evidence.
6. The plans, in the order below, for box ids, exact `Owns:` and accept commands.

## The plans

One plan per PR, promoted in wave order. Every plan header carries `Depends-On: no-dep` (I8); edges sit on the boxes that need them. The last column names the boxes outside this program that the plan's box edges name; edges between program plans are in `04-execution-guide.md`.

| PR | Plan | Prefix | Boxes | Wave | Scope (rulings) | External boxes named by its edges |
|---|---|---|---|---|---|---|
| 1 | `agent/plans/PLAN-fu-security-now.md` | FS | 15 | 0 | merge path confinement (S1), egress seal (S3), route hardening (S2a), domain-claim record report-only (S2b), merge database refusal with no override (S4), namespace-scoped cluster credential (S7), autostart without secrets (N1), four docs pages in 13 locales (S6, I4); F10' | none |
| 2 | `agent/plans/PLAN-fu-signed-updates.md` | UM | 7 | 0 | signed CLI update manifest with a two-release rollout (S5, F10', I6) | PLAN-post-quantum PQ2 |
| 3 | `agent/plans/PLAN-fu-legal.md` | FL | 5 | 0 | option D, early-access addendum, next Terms version with floor plus super-cap (F39, F42, I2) | none |
| 4 | `agent/plans/PLAN-fu-secrets.md` | FK | 12 | 0 | Secrets tab, write-only rule, per-key audit, per-key fork policy, `.env` import, machine-seal opt-in (F11, F12', F16, F8', F36) | PLAN-run-animations RA13 |
| 5 | `agent/plans/PLAN-fu-foundation.md` | FD | 24 | 1 | diff coverage, data-path classifier, redaction, maintenance state, parking, claim enforcement, apply-window egress, pool floor, keep-until mark, machine-job licences, fork hygiene, sealed secrets, signed org policy object, result format (F15, F22, F29, F36, F37, F38, I3, I5, F27'') | PLAN-post-quantum PQ2, PLAN-console-audit-r2 AU4 |
| 6 | `agent/plans/PLAN-fu-foundation-cluster.md` | FC | 7 | 1 | image inventory, fork role from state, CronJob suspension, egress-deny policy, cluster result producer (F40) | none |
| 7 | `agent/plans/PLAN-fu-detection.md` | DT | 17 | 1 | signed vulndb on data.rediacc.com, machine inventory, offline matcher, daily scan, advisory producer, change cases, `image_findings` (F2, F25, F32, F33, F7) | PLAN-post-quantum PQ2, PLAN-sma-chat-loop CL3 and CL13, PLAN-sma-onprem-ai OP8 |
| 8 | `agent/plans/PLAN-fu-rehearsal.md` | RH | 15 | 2 | `renet repo rehearse`, diff-derived recipe, replay proof, noise lists, download cache, host knowledge, malware check (F1', F3, F5, F14, F21, F24'', F26, F29, F34, D1 to D4) | PLAN-post-quantum PQ2 |
| 9 | `agent/plans/PLAN-fu-cluster-rehearsal.md` | KR | 5 | 2 | cluster rollout rehearsal, never the basis for a standing approval (F40) | none |
| 10 | `agent/plans/PLAN-fu-approvals.md` | AK | 11 | 2 | approver credential list signed by an org admin, renet-verified assertions, lifetime, cross-machine validity, consent kind, tiers (I1, F28, F28', F30, F31', F35', F39, F41) | PLAN-config-unlock-security A2 and A4, PLAN-post-quantum PQ2 |
| 11 | `agent/plans/PLAN-fu-apply.md` | FA | 14 | 3 | short-stop apply, strategy ladder, standing-approval evaluator, outside effects, fix-flow wiring (F3, D2, F17, F9'/F19', F22, F23, F7, I2) | PLAN-sma-security-first SC2 and SC3, PLAN-sma-executor-cost EC1 |
| 12 | `agent/plans/PLAN-fu-surfaces.md` | UX | 14 | 4 | change-case board, case chats, org settings cards, two-admin loosening, strategy popups, exposure check, evidence export (F4, F13, F18, F33, F41, I7) | PLAN-org-security-levels A3, R4 and X2, PLAN-settings-ui-components SU2 and SU4, PLAN-run-animations RA12 |
| 13 | `agent/plans/PLAN-fu-cluster-apply.md` | KA | 5 | 5 | cluster tapped apply; unattended cluster applies out of scope (F40) | PLAN-csi-staging-redesign V1, PLAN-canary-on-clusters C4 |
| 14 | `agent/plans/PLAN-fu-docs-translation.md` | DX | 4 | 5 | English pages, the `cve-patch` runbook on the product verbs, the single 12-locale translation wave, this checklist closed | none |

Box kinds over the program: 101 writer, 42 live, 7 lead, 5 operator-only. `Owns:` in each plan header is the authoritative file list.

## Program rules

- **Security first** (F10'). The reviewed security plan merges ahead of everything else as PR 1; S5 runs beside it as its own plan. Program-only isolation work ships in the foundation.
- **Rehearsal on the machine, no executor time** (F1, F1'). A rehearsal is one renet verb run as a detached job; scheduled and air-gapped runs are identical. Only the AI experiment that finds a change description is a chat session on the org's executor budget (F1a).
- **Data or internet, never both** (F21, F24''). A rehearsal fork holding production data reaches the outside only through the machine download cache under per-connection, per-rehearsal and daily limits. Licence, mail, payment and webhook hosts are never reachable from a fork.
- **Seal by effects** (F8'). On-disk credentials are in every fork because a fork is a block copy. Sealed means egress none after pull, no public route, schedulers, mailers, queue workers and webhook senders parked from renet state, downloads only through the cache, deletion at job end, no backup and no CRIU dump.
- **No model at apply time** (F9'/F19'). An unattended apply runs only under a standing approval an org admin signed, and only for image tag or digest changes within the rule's limits. Every other change needs a passkey tap.
- **The machine verifies approvals** (I1, F28'). The account server transports assertions and never vouches for them. New signatures wait for the post-quantum scheme (I6).
- **Public repo rule**. Plans and context carry defect ids and `file:line` with the intended fix, never trigger-level detail of an unfixed hole.
- **Clean break** (CLAUDE.md rule 2). No shims, deprecation windows or dual code paths. The one staged rollout is S5's two releases, which old clients need to keep updating.
- **English first, then translation** (small-model-ai R1, R2, R7, L1). English text is settled first, and nothing merges half-translated or in a pending state. UI strings ship with their 12 other locales inside the plan that adds them (FS8, FK8, AK8, FA9, UX8). AI-facing text stays English-only. Docs pages land in the single wave of PLAN-fu-docs-translation, except the four corrected security pages, which ship early in 13 locales (I4).

## Operator-only boxes

- UM3: mint the CLI release key offline and hand over the public half.
- FL1: Estonian counsel, then US wording, on the cap, the data-loss exclusion, the addendum and the "lossless" wording.
- FL4: publish the Terms version as material with 30 days' notice.
- DT4: mint the vulndb key offline and run the first signed publish.
- AK7: early access per signed addendum, then the general-availability switch.

## External gates to watch

- **PLAN-post-quantum PQ2** gates every new signature (I6): UM1, UM2, UM5, DT2, DT3, DT4, FD14, RH7, RH8 and AK3, and through FD14 also RH5, FA3, UX3 and UX10.
- **PLAN-org-security-levels A3 and R4** gate UX10; R4 itself waits on PLAN-cli-approval-tap AP8.
- **PLAN-settings-ui-components SU2 and SU4** gate UX3.
- **PLAN-sma-chat-loop CL3 and CL13** gate DT11.
- **PLAN-canary-on-clusters and PLAN-csi-staging-redesign** still read `Status: proposed`; KAL1's edges on C4 and V1 are confirmed with the operator before KA is promoted.

## Staffing

- **Opus** for artifacts that are their own oracle: merge path confinement (FS1, FS4), the egress seal (FS2, FD8), route ownership (FS3, FS5, FD7), the recipe classifier (RH2, RH4), the approval verifier (AK3, AK4), the signed org policy object (FD14) and the standing-approval evaluator (FA3).
- **Sonnet writers in leases** where the oracle exists: ports, CLI verbs and the generated contract, web UI, the 12-locale translation boxes and the docs pages.
- **Haiku** only for bounded read-only lookups.
- **Live runners** per target: hostinger for `renet-live`, bench for `account-smoke` and `cli-bench`, the local KVM fleet for the cluster proofs (FSL1 S7 control, FCL1, KRL1, KAL1) and for vm:check.
- One lease writer per file-disjoint group, `Owns:` stated verbatim in every brief; files with several owners follow the order in `04-execution-guide.md`.
