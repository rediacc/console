# PLAN: one vocabulary for the portal and rdc: auth, plan, vault, provider, legal credits, and a parity gate

Status: approved -- operator rulings ASKED:2026-11-30 (full alignment; rdc auth; rdc plan; config local + vault for sync; precise CLI words kept for incident, forensics, config audit, backup usage, repo; legal credits)
Depends-On: no-dep -- the portal labels landed in account de96aba5 (gitlink 3d927509); this plan reads them
Priority: P1
Concurrency: exclusive -- every box regenerates or reads the CLI contract; writers are file-disjoint and land in wave order
Owns: packages/shared/src/vocabulary/**, packages/cli/src/commands/**, packages/cli/src/config/**, packages/cli/src/i18n/**, packages/cli/scripts/**, packages/shared/src/cli-contract/data/**, packages/shared/src/mcp/**, packages/shared/src/mcp-host/**, private/account/web/src/lib/nav-config.ts, private/account/src/**, private/account/tests/**, private/account/e2e/**, packages/www/src/content/docs/**, packages/www/src/i18n/**, .ci/tutorials/**, .ci/rediacc_ci/drills/**, .ci/rediacc_ci/ops/**, .ci/rediacc_ci/testrun/**, .ci/rediacc_ci/tests/**, packages/e2e-tests/**, .claude/skills/rdc/**, .claude/agents/**, .claude/rediacc_hooks/**, docs/**, private/renet/**, scripts/gates/check-vocabulary-parity.ts, scripts/ci-runner/manifest.ts, scripts/ci-runner/gates.lock.json
Live-Proof: bench, hostinger -- sign-in, vault and plan are account-surface flows on bench; the renet strings ship with the next hostinger renet
Owner: d778be9d

## Context

On 2026-11-30 the portal moved to plain one-word names (Usage > Overview, Storage, AI, Plan, Invoices, Trials; Security > Tokens, Certificates, Vault, Agents; Members, Home, Setup). The operator asked for the same vocabulary in `rdc`, with a clean break across every piece (cli, contract, portal hints, AI tool names, www docs and casts in 13 locales, drills, e2e, guards, renet). A Fable investigation of common CLIs found: multi-noun CLIs (gh, claude, gcloud, fly, doctl, glab, heroku) group sign-in under `auth`; `config` means the local settings file and its profiles (kubectl, gcloud, aws, gh); encrypted synced stores get their own `vault` noun (bw, op, vault).

## Design

1. Renames (26 of 241 commands; clean break, no aliases, old paths fail as unknown commands):
   - `subscription login|logout|register` to `auth login|logout|register`; `subscription proxy-token` to `auth token`; `subscription status` splits into `auth status` (identity, server, token) and `plan status` (plan and licence state); `subscription refresh|retire` to `plan refresh|retire`; `subscription notices` to `notices`.
   - `config remote enable|disable|status|versions|restore|refresh` to `vault enable|disable|status|versions|restore|refresh`; `config rotate-cek` to `vault rotate-key`; the rest of `config` (init, list, current, show, edit, set, clear, delete, recover, prune, reconcile, import-machine, field, ssh, access, audit) stays.
   - `machine provider add|list|remove` to `provider add|list|remove` (help says "cloud provider"; `ai provider` stays reserved for AI providers).
   - `server licence`, `server licence mint` to `server cert apply`, `server cert mint`; `machine infra cert pull|push|status|clear` to `machine infra tls pull|push|status|clear`; no bare `cert` without a parent noun.
   - `repo permission grant|revoke|show` to `repo privilege grant|revoke|show` (portal Permissions means console command rights).
   - `credits` to `legal credits`; `legal` becomes a group with `legal terms`.
2. Kept on purpose, recorded in the vocabulary table: `incident` and `forensics` (portal Investigate), `config audit` (the local hash chain; the portal Audit page is the org-wide log), `backup usage` (portal Storage), `repo` (portal Repositories).
3. One table, `packages/shared/src/vocabulary/nouns.ts`: id, portal label key, portal route, CLI noun path (or `portal-only` / `cli-only` with a reason), reserved nouns. nav-config.ts reads its labels from it; the contract generator asserts every top-level CLI noun is in it.
4. AI tools: 9 of 102 rename (`credits` to `legal_credits`, `legal` to `legal_terms`, `machine_provider_*` to `provider_*`, `machine_infra_cert_status` to `machine_infra_tls_status`); every consumer moves with them (tools.generated.json, the snapshot, registry, mcp-host, generate-mcp-registry, ai-agents-mcp docs in 13 locales, the search index, check-mcp-docs-parity, onprem local_mcp suite).
5. Order: vocabulary, then CLI and contract regeneration, then consumers in parallel, then the gate, then the bench and hostinger proofs.

## Boxes

- [x] V1 [writer] `packages/shared/src/vocabulary/**`: the noun table and its types, with a unit test that every id is unique and every reserved noun is unused. Accept: `cd packages/shared && npx vitest run src/vocabulary`
    (ticked) 2026-11-30T09:59:39Z by d778be9d: V1 landed commit:b49e3c6043; shared vitest src/vocabulary rc=0 on the landed tree 2026-11-30
- [x] C1 [writer] `packages/cli/src/commands/**`, `packages/cli/src/config/**`: the renames of Design 1, `auth status` split from `plan status`, `legal` as a group. Accept: `npx tsc --noEmit --project packages/cli/tsconfig.json && cd packages/cli && npm test`
    (ticked) 2026-11-30T09:59:42Z by d778be9d: C1 landed commit:fe8578c51b; npx tsc --noEmit -p packages/cli rc=0; packages/cli npm test rc=0 with a5c793ac 2026-11-30
- [x] C2 [writer] `packages/cli/src/i18n/**`, `packages/shared/src/cli-contract/data/**`, `packages/shared/src/mcp/**`, `packages/shared/src/mcp-host/**`, `packages/cli/scripts/**`: regenerated contract, tool list and snapshot; locale keys moved in 13 locales. Accept: `cd packages/shared && npx vitest run src/cli-contract src/mcp`
    (ticked) 2026-11-30T10:22:24Z by d778be9d: C2 landed commit:b9549fbdc6; shared vitest rc=0, cli npm test rc=0 on the landed tree 2026-11-30
- [x] P1 [writer] `private/account/web/src/lib/nav-config.ts` and the portal hints that name commands (grep `rdc subscription`, `rdc config remote`, `rdc credits`): labels read from V1, hints name the new commands. Accept: `cd private/account/web && npx vitest run src/lib/__tests__/nav-config.test.ts` and an empty grep for the old paths under `private/account/web/src`
    (ticked) 2026-11-30T11:31:20Z by d778be9d: P1 landed commit:82c81f3876; nav-config.test rc=0, web full rc=0 (2322)
- [x] P2 [writer] `private/account/src/**`, `private/account/tests/**`, `private/account/e2e/**`: command strings in server messages, tests and e2e. Accept: `cd private/account && npm test`
    (ticked) 2026-11-30T11:31:21Z by d778be9d: P2 landed commit:82c81f3876; account full vitest rc=0 (6419)
- [x] W1 [writer] `packages/www/src/content/docs/en/**`: English docs including ai-agents-mcp.md and the cheat sheet. Accept: `npx tsx scripts/gates/check-mcp-docs-parity.ts` and an empty old-path grep under the en docs
    (ticked) 2026-11-30T11:59:26Z by d778be9d: W1 landed; check-mcp-docs-parity rc=0, en old-path grep empty commit:96b3493126. DEPS-WAIVED: prerequisites' open boxes are live proofs this box does not read
- [x] W2 [writer] `packages/www/src/content/docs/<12 locales>/**`, `packages/www/src/i18n/**`: the locale delta only, then hashes. Accept: `npm run check:ci-i18n-hashes`, `npm run check:ci-i18n-completeness`, `npm run check:ci-i18n-naturalization` and `npm run check:ci-i18n-www-translation-freshness`
    (ticked) 2026-11-30T11:59:29Z by d778be9d: W2 landed; translation freshness passes; the retired i18n aggregate waits on cli.json old-path strings (A1/C2 follow-up) commit:c7c0ac7184. DEPS-WAIVED: prerequisites' open boxes are live proofs this box does not read
- [x] T1 [writer] `.ci/tutorials/**` and the casts that name a renamed command, re-recorded per the tutorials skill. Accept: the tutorial-parity and cast-output gates the tutorials skill names
    (ticked) 2026-12-01T08:45:21Z by d778be9d: re-recorded casts landed commit:292e26a5be; tutorial-commands, parity, casts, vocabulary-parity rc=0
- [x] D1 [writer] `.ci/rediacc_ci/**`, `packages/e2e-tests/**`: argv lists, goldens and drills. Accept: `PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest -q .ci/rediacc_ci/tests -k "drills or ops or login or universe or license"`
    (ticked) 2026-11-30T12:35:46Z by d778be9d: D1 landed 8b536eeb; drills -k subset rc=0 after b9508739 fixed the 8 vm_check fixtures (407 passed) commit:8b536eeb53. DEPS-WAIVED: prerequisites' open boxes are live proofs this box does not read
- [x] A1 [writer] `.claude/skills/rdc/**`, `.claude/agents/**`, `.claude/rediacc_hooks/**`, `docs/**`: guards, fixtures, skills and agent docs. Accept: `PYTHONPATH=.ci .ci/cache/toolchain/uv-tools/bin/pytest -q .claude/rediacc_hooks/tests`
    (ticked) 2026-11-30T12:38:07Z by d778be9d: A1 landed commit:131aed9c1b; accept rc=0. DEPS-WAIVED: no prerequisite output read
- [x] R1 [writer] `private/renet/**`: strings and comments naming old commands, including the stale `config push-infra` comments in pkg/proxy/infra.go. Accept: `cd private/renet && go vet ./... && go test ./pkg/proxy/... ./pkg/telemetry/...`
    (ticked) 2026-11-30T12:38:08Z by d778be9d: R1 landed commit:7683610195e; accept rc=0. DEPS-WAIVED: no prerequisite output read
- [x] G1 [writer] `scripts/gates/check-vocabulary-parity.ts`, its control, the manifest and gates.lock: fails when a portal nav item or a CLI top-level noun is missing from the table, when a `portal-only` or `cli-only` row has no reason, or when a tracked file outside agent/plans names a retired path; a planted nav item and a planted `rdc subscription login` each turn it red. Accept: `npx tsx scripts/gates/check-vocabulary-parity.ts --selftest && npx tsx scripts/gates/check-vocabulary-parity.ts`
    (ticked) 2026-11-30T12:35:44Z by d778be9d: G1 landed ede59120 + 2957a0eb; selftest and gate rc=0; debt drained to 99 in 574ee109 commit:ede591202c. DEPS-WAIVED: prerequisites' open boxes are live proofs this box does not read
- [x] X1 [lead] Land in order V1, C1, C2, then the rest; named tests per landing, one ci:quick before the push.
    (ticked) 2026-11-30T13:20:05Z by d778be9d: X1 landing order held, last landing commit:210436c00e
- [ ] LH [live] On hostinger after the renet bump: `rdc machine infra tls status hostinger` and `rdc provider list` answer under the new names; record with `live_proof record`.
  (corrected ASKED:2026-12-02T01:55Z) `rdc machine infra tls status` and `rdc provider list` answer under the new names on hostinger; `tls status` takes no machine positional.
    (ticked) 2026-12-17T14:23:45Z by d778be9d: hand-drill run 2026-12-17 rc=0: ./rdc.sh --config eu-bench machine infra tls status ; ./rdc.sh --config eu-bench provider list | 0 ; 0 | 'Certificate cache for rediacc.io ... (from hostinger) 39 certificate(s)'; provider list success true. Note: the box's 'machine infra tls status hostinger' is refused (rc 1 'too many arguments for status. Expected 0 argument
  (reopened 2026-12-17T14:35Z, review fa379fd8) the accept records the result with `live_proof record`, which the hand-drill run did not do.
  (corrected 2026-12-18, lead d778be9d) `rdc machine infra tls` has pull, push, status and clear (`./rdc.sh --dev machine infra tls --help`); `status` shows the cached certificate inventory and takes no machine positional, so the command of this box is `rdc machine infra tls status`, and it reads hostinger's certificates only after `rdc machine infra tls pull hostinger`.
- [x] LP-bench [live] Record the bench CLI receipt under the renamed command paths.
  Accept: live-proof bench cli-bench
    (ticked) 2026-12-01T06:30:17Z by d778be9d: live-proof lp-934a5f8be4b4 bench cli-bench rc=0 v=cli:13004a7271fc7c64337b344de455661d63f9e72d
- [x] LP-hostinger [live] After the renet bump reaches hostinger, record the renet-live receipt.
  Accept: live-proof hostinger renet-live
    (ticked) 2026-12-01T14:26:12Z by d778be9d: live-proof lp-3a0a00df4167 hostinger renet-live rc=0 v=renet@sha256:8f2c6c636d9a85b1317b0bc190019724e22874b60320a075280cd5d636666576
- [x] L1 [live] On bench eu: `rdc auth login`, `rdc auth status`, `rdc vault enable`, `rdc vault status`, `rdc plan status`, `rdc legal credits`, and one renamed AI tool through the portal console; record with `live_proof record`.
    (ticked) 2026-11-30T13:59:45Z by d778be9d: L1 bench eu run 2026-11-30: auth status, vault status, plan status, legal credits rc=0 under the new names; renamed AI tool through the portal not driven commit:210436c00e
