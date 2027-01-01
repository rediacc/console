# 04. Execution guide

Status: planning, 2026-12-07. The fourteen plans cover file-disjoint areas except the shared files in the collision table below. Box ids, exact `Owns:` globs and accept commands live in the plans; this guide carries the order, the dependency mechanics, the gate cost per change kind and the definition of done. Source of the split: `/home/developer/rag-probe/discovery/fork-upgrades/04-program-split.md`.

## Before anything

1. Read `02-decisions.md`. F1 to F42, D1 to D6 and I1 to I8 override every discovery report and review round.
2. The lead registers each plan (`worklist.py --plan-new <me> <plan> --write`), promotes it in the same commit as the plan file, and opens one epic per plan (`worklist.py --epic <me> new --plan <plan> <title>`). Writers in leases do not run these verbs.
3. Read box ids and their edges from `python3 .claude/hooks/stop/worklist.py --plan-boxes <plan>`, never from memory. The machinery orders prerequisites and refuses a lease, tick or plan-tick on an unfinished one.

## PR map

One plan per PR, and a plan rides exactly one PR. Plans are promoted in wave order (I8); the PR number is the promotion order.

| PR | Plan | Wave | vm:check it owes | Live proof |
|---|---|---|---|---|
| 1 | PLAN-fu-security-now (FS) | 0 | renet (FSV1) | hostinger `renet-live`; bench and KVM controls FSL0, FSL1 |
| 2 | PLAN-fu-signed-updates (UM) | 0 | none (CLI only) | bench `cli-bench`; release proofs UM4, UM6 |
| 3 | PLAN-fu-legal (FL) | 0 | none | none (www translation keys only) |
| 4 | PLAN-fu-secrets (FK) | 0 | account (FKV1) | bench `account-smoke`; FKL1 |
| 5 | PLAN-fu-foundation (FD) | 1 | renet and account (FDV1) | hostinger `renet-live`, bench `account-smoke`; FDL1 |
| 6 | PLAN-fu-foundation-cluster (FC) | 1 | renet (FCV1) | hostinger `renet-live`; KVM fleet FCL1 |
| 7 | PLAN-fu-detection (DT) | 1 | renet and account (DTV1) | hostinger `renet-live`, bench `account-smoke`; DTL1 |
| 8 | PLAN-fu-rehearsal (RH) | 2 | renet (RHV1) | hostinger `renet-live`; bench RHL1 |
| 9 | PLAN-fu-cluster-rehearsal (KR) | 2 | renet (KRV1) | hostinger `renet-live`; KVM fleet KRL1 |
| 10 | PLAN-fu-approvals (AK) | 2 | account and renet (AKV1) | bench `account-smoke`, hostinger `renet-live` |
| 11 | PLAN-fu-apply (FA) | 3 | renet and account (FAV1) | hostinger `renet-live`, bench `account-smoke`; FAL1 |
| 12 | PLAN-fu-surfaces (UX) | 4 | account and renet (UXV1) | bench `account-smoke`, hostinger `renet-live`; UXL1 |
| 13 | PLAN-fu-cluster-apply (KA) | 5 | renet (KAV1) | hostinger `renet-live`; KVM fleet KAL1 |
| 14 | PLAN-fu-docs-translation (DX) | 5 | none | none (docs content only) |

Readiness, not a serial schedule: a box starts as soon as its own edges are ticked, so boxes of a later plan may be built before its PR opens. The PR order decides what merges when.

## Waves and the boxes that start together

- **Wave 0:** FSL0, FSC1, FS1, FS6, FS7, FS9; UM3; FL1, FLC1; FKC1, FK1, FK2, FK3. UM1 and UM2 open when PLAN-post-quantum PQ2 is ticked.
- **Wave 1:** FDC2, FDC3, FD1, FD4, FD15 at once; FD5, FD8 and FD9 on their FS edges; FD14 on PQ2. FC2 and FC3 after FS6. DT1, DT5, DT9 and DT10 at once (no wave-0 edge, so they may open beside wave 0); DT2 and DT3 on PQ2.
- **Wave 2:** RHL0, RH1, RH6; RH7 on PQ2. KR1 once RH1, FC2, FC3 and FC4 are ticked. AK1 (may open in wave 1); AK6 once FL2 is ticked.
- **Wave 3:** FAC1, FA1, FA5.
- **Wave 4:** UX1, UX4, UX5, UX6, UX10.
- **Wave 5:** KA1; DX1, DX2.

F40 binds the cluster plans: no KR edge names a Docker live box, so cluster rehearsal cannot slip behind Docker rehearsal.

## File-collision order

`block_plan_concurrency` refuses a second writer on a file another live plan owns, so these files are edited in the stated order, one lease at a time. Each owning plan repeats its row in its `Concurrency:` line. Path shorthand: `rn/` is `private/renet/`, `ac/` is `private/account/`, `cli/` is `packages/cli/src/`, `sh/` is `packages/shared/src/`.

| File | Order (one lease at a time) |
|---|---|
| `rn/pkg/repomerge/merge.go` | FS1, FS4 |
| `rn/pkg/repository/merge_plan.go` | FS4, FD2 |
| `rn/pkg/router/routes.go` | FS3, FD5, FD17 |
| `rn/pkg/router/{docker,claims}.go` | FS5, FD7 |
| `rn/pkg/egress/**` | FS2, FD8 |
| `rn/cmd/renet/repository_fork.go` | FS2, FD9, FD11, FD12, RH9 |
| `rn/cmd/renet/repository_commit.go` | FD9, FD11 |
| `rn/pkg/repository/state.go` | FS7, FD6, FD10 |
| `rn/cmd/renet/repository_autostart.go`, `runtime_commands.go` | FS7, FD13 |
| `rn/cmd/renet/repository_gc.go` | FD10 only; PLAN-sma-guardrails GR13 reads the mark (FDC2) |
| `rn/pkg/reporuntime/kube.go` | FS6 only (FC4 uses a new file) |
| `rn/pkg/vulndb/**`, `publish_vulndb.py` | DT2, DT3, DT6, DT7, RH8 |
| `rn/pkg/inventory/**` | DT5, DT8, FC1 (`kube.go` only) |
| `rn/pkg/approval/**` | AK3, AK4 |
| `rn/pkg/apply/**` | FA1, FA2, FA3, FA4, FA7, UX5, KA1, KA2 (separate files after FA1) |
| `rn/pkg/rehearse/**` | RH3, RH4, RH5, RH9, KR1 (`kube/` only) |
| `sh/audit/console-events.ts` | FK3, FD16, FA7 |
| `sh/policy/signed-envelope.ts` (new) | FD14, FA3; PLAN-cli-approval-tap AP13 after FD14 (FDC3) |
| GEN (`contract.generated.ts`, `command-docs.ts`, `cli.json` in 13 locales) | FS8 (`cli.json` only), FK4, FK6, FDC1, DT13, RH10, FA8, UX9 |
| `cli/commands/repo-secret.ts` | FK3, FK4, FK6, FDC1 |
| `cli/services/ai/tools.ts` | after sma (GR1, CK15, CK11, GR19, CL7, CL13): DT11, RH11 |
| `cli/services/serve/ai-routes.ts` | sma SC3, EC1, then FA5 |
| `cli/services/ai/fix-prompt.ts` | PLAN-sma-security-first SC2, then FA5 |
| `ac/src/db/schema.ts`, drizzle numbers | DT10 = 0216, AK1 = 0217; re-number at landing if main moved |
| `ac/src/routes/index.ts` | FD16, then UX10 |
| `ac/src/routes/unattended.ts` | AK6 only |
| `ac/src/routes/fix-approvals.ts`, `FixApprove.tsx` | AK5 only |
| `locales/*/console.json` | PLAN-run-animations RA13, then FK5 (en), FK8 |
| `locales/*/approve.json` | AK2 (en), AK8 |
| `locales/*/advisories.json` | FA6 (en), FA9, UX1 (en), UX8 |
| `locales/*/settings.json` | UX3 (en), UX8; after PLAN-settings-ui-migration |
| `OrganizationSettings.tsx` | UX3, after PLAN-settings-ui-migration |
| `RepoDetail.tsx` | FK5 only; `ui/tabs.tsx` not edited (PLAN-chat-surface) |
| `ConfigEditor.tsx` | not edited; request through FKC1 |
| `www/en/risk-free-upgrades.md`, `tutorial-forking.mdx` | FS9, DX1 |
| `packages/www/src/i18n/translations/*.json` | FL3 only |

## Cross-program coordination boxes

No program writer edits another plan. Each change to another plan is a lead box that writes a correction line there and files a worklist item for its owner.

| Box | Tells | What |
|---|---|---|
| FSC1 | owner of PLAN-ai-security-fixes-mobile | RV5 is replaced by PLAN-fu-security-now.md#FS4, a hard merge database refusal with no `--force` (I2) |
| FLC1 | owner of PLAN-ai-security-fixes-mobile | LG3 is revised by PLAN-fu-legal.md#FL3 under F42 (I2) |
| FKC1 | owners of PLAN-config-editor and PLAN-config-change-awareness | hide the reveal for repo secret paths in `ConfigEditor.tsx`; align with PLAN-sma-secrets SC5 and SC8; `ui/tabs.tsx` stays with PLAN-chat-surface (F12') |
| FDC2 | owner of PLAN-sma-guardrails | FD10 builds the one keep-until and skip-backup mark, and GR13 reads it (I3) |
| FDC3 | owner of PLAN-cli-approval-tap | FD14 builds the signed org policy object, and AP13 carries its setting inside it (I5) |
| FAC1 | owner of PLAN-sma-chat-loop | CL14 is replaced by PLAN-fu-apply.md#FA5, which owns the fix-flow wiring (I2, F7) |

## Dependency mechanics (I8)

- Every plan header reads `Depends-On: no-dep -- <reason>`. No plan-level edge exists; the dependency machinery reads the box lines.
- Every edge sits on the box that needs it, as a `Depends on:` clause: a comma list ending in a period, with any label in the next sentence, because the parser stops at the first ";" or "(" (`.claude/hooks/stop/wl_plandeps.py`). Example: `Depends on: FD1, PLAN-fu-security-now.md#FS4.`
- A box with no edge says `Depends on: none.`
- Box ids match `^[A-Z][A-Za-z]{0,3}\d` and carry no hyphen, so an edge can name them. Suffix letters: `V` for a vm:check box, `L` for a live run, `C` for lead coordination or a CLI batch.
- `LP-<target>` boxes keep their hyphen per the live-proof rule (`Accept: live-proof <target> <check-id>`) and are never named in an edge.
- A cross-plan edge names `PLAN-x.md#<ID>`. Every external plan an edge names is already Promoted, except PLAN-canary-on-clusters and PLAN-csi-staging-redesign (both `Status: proposed`), which KAL1 names; confirm before PLAN-fu-cluster-apply is promoted.
- Signature boxes (UM1, UM2, UM5, DT2, DT3, DT4, FD14, RH7, RH8, AK3) name `PLAN-post-quantum.md#PQ2` and wait for it (I6).

## Gates and proofs per change kind

Unit acceptance is a named test or `npm run ci -- --narrow`; the full `ci:quick` runs once per batch right before the push.

| Change kind | Local acceptance | Extra cost |
|---|---|---|
| renet (`private/renet/**`) | `go test` on the named packages, `sudo` where a test needs root (egress, apply) | `npm run vm:check -- --changed` VERIFIED for the renet side; `live-proof hostinger renet-live` |
| account server and web (`private/account/**`) | named vitest files under `tests/integration/` and `web/` | account vm:check; `live-proof bench account-smoke` |
| shared (`packages/shared/src/**`) | named vitest files in `packages/shared` | an account vm:check plus a bench live proof, as for account |
| CLI (`packages/cli/src/**`) | named vitest files; for a new verb, the generated contract checks `npm run check:cli-docs` | `live-proof bench cli-bench`; CLI remote paths count toward the renet side of vm:check |
| i18n (CLI, account web, www keys) | `npm run check:i18n` | 12 locales per English key, inside the same plan (FS8, FK8, AK8, FA9, UX8) |
| www docs pages | `npm run validate:content -w @rediacc/www`; `npm run check:ci-i18n-www-translation-freshness` for the locale copies | 12 translated copies per page; four early (FS10), the rest in DX3 |
| prose (plans, program files, English pages) | `npm run check:ci-prose-style` | none |
| release pipeline (`.ci/rediacc_ci/**`) | `PYTHONPATH=.ci python3 -m pytest .ci -k <name>` | release proofs on edge and stable (UM4, UM6) |

Bench and hostinger runs start at once; KVM fleet boxes (FSL1 for S7, FCL1, KRL1, KAL1) wait for the fleet. No CLI writer runs during a vm:check, which rebuilds the CLI per call.

## Definition of done

- Every box of the fourteen plans is ticked with probed evidence, and `CHECKLIST.md` is ticked line by line after each plan.
- The security fixes S1, S2a, S2b, S3, S4, S7 and N1 each carry a control that fails on the old code, and FSL1 recorded the bench and KVM controls.
- Every signature the program adds (CLI update manifest, vulndb, host catalogue, known-bad lists, approver list, org policy object) is built on the post-quantum scheme and verified offline by its reader.
- A real patch upgrade is rehearsed on bench with a matching replay and a measured pause (RHL1), and a tapped apply with a planted failure restores the rollback point losslessly (FAL1).
- An approval verified by renet refuses a replayed assertion and an assertion for another recipe (AK3), and a two-admin org cannot loosen the maintenance policy with one admin (UX10, UXL1).
- Cluster rollout rehearsal and tapped apply are proven on the KVM fleet (KRL1, KAL1); unattended cluster applies stay out of scope.
- Every row of `01-verified-context.md` is fixed with a regression test, or named in a plan with its door if it cannot be.
- All 13 locales of every human-facing page and string the program changed are delivered, with no pending state on any branch.
- The `cve-patch` runbook runs on the product verbs (DX2), and the docs-sync point is recorded (DX4).
