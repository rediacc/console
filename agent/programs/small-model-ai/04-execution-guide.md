# 04. Execution guide

Status: planning, 2026-12-06, updated after review rounds 1 and 2. The eleven plans cover file-disjoint areas; the sequencing below replaces the discovery's work order (D-30). Box ids, exact `Owns:` globs and accept commands live in the plans; this guide carries the order, the dependency picture, the gate cost per change kind and the definition of done.

## Before anything

1. Read `02-decisions.md`. R0 to R56 and the adjusted defaults override every discovery report.
2. The lead registers each plan (`worklist.py --plan-new <me> <plan> --write`), promotes it in the same commit as the plan file (`--promote`), and opens one epic per plan (`worklist.py --epic <me> new --plan <plan> <title>`). Writers in leases do not run these verbs.
3. Read each plan's `Depends-On:` signatures from `python3 .claude/hooks/stop/worklist.py --plan-boxes <plan>`, never from memory. The machinery orders prerequisites and refuses work on unfinished ones (R35); nobody reorders Promoted by hand.
4. Import the prototype zip into `private/ai-lab` first (PLAN-sma-foundation). Until it lands, the zip at `/home/developer/.cache/rediacc/ai-lab/prototype-20261206T2111Z.zip` (sha256 `3201359176a73fb5f0defeefce6406c00349adf515b8a4bed5dc81d88ac6bb0c`) is the only copy of the simulator, the eval sets and the benchmark results; a writer verifies the sha256 before using it.

## PR map

One plan set per PR, and a plan rides exactly one PR (CLAUDE.md, Stop hook). Review round 2 (`/home/developer/rag-probe/discovery/19-fable-round2.md`, M2) and lead decision L3 a give the program this map. PR 1 merges first so the fixes for live holes reach `main` without waiting on the rest of guardrails and secrets.

| PR | Plan set | vm:check it owes | Shared landing |
|---|---|---|---|
| 1 | PLAN-sma-security-first (GR1, GR2, GR3, GR18, SC1 to SC4, SX1, LP-bench) | none: cli surface only, bench and hostinger proof | none |
| 2 | PLAN-sma-foundation | none | none |
| 3 | PLAN-sma-guardrails, PLAN-sma-secrets (the remaining boxes) | account, once | A (policy) |
| 4 | PLAN-sma-command-knowledge | account, once | B (knowledge) |
| 5 | PLAN-sma-chat-loop | account, once (CL4, CL7's shared edit) | none |
| 6 | PLAN-sma-executor-cost | account, once (`private/account` boxes EC11, EC16, EC17) | none |
| 7 | PLAN-sma-gpu-check | none | none |
| 8 | PLAN-sma-onprem-ai, PLAN-sma-byo-relay | account, once; renet, once (OP1) | C (profiles) |
| 9 | PLAN-sma-content-translation | account, once (translated account web locales) | none |

Six PRs owe an account vm:check (PRs 3, 4, 5, 6, 8 and 9; 40 to 130 minutes each, finding L1), and PR 8 also owes a renet one. PRs 2 to 7 may open in any order the dependency machinery allows; PR 9 waits on the boxes CT11 names.

## Box edge form

Plan headers carry `Depends-On: no-dep`; every edge sits on the box that needs it (L3). A box's `Depends on:` clause is a comma list ending in a period, with any labels in the next sentence, because the parser stops at the first ";" or "(" (`.claude/hooks/stop/wl_plandeps.py:892`). A cross-plan edge names `PLAN-x.md#<sig8>` read from `worklist.py --plan-boxes`; `python3 -I /home/developer/rag-probe/discovery/scripts/check_sigs.py` must report 0 unresolved after any box edit.

## Sequencing

Round 1 of the independent review (`/home/developer/rag-probe/discovery/18-fable-round1.md`, section 12) replaced the D-30 wave order. Steps describe readiness, not a serial schedule (R34): a box starts as soon as its own prerequisites are ticked, and writers on file-disjoint groups run side by side.

| Step | Name | Boxes | Waits on |
|---|---|---|---|
| 1 | **wave 0-sec: PLAN-sma-security-first, PR 1, cli-only** | GR1 (required gate and guard pipeline), GR3, GR18's cli-side refusal, GR2 in its refusing form (the hosted MCP route refuses a call that needs a hold until the approval-tap boxes land), SC1 to SC4, SX1 (threat model), LP-bench | nothing: no ai-lab, no vm:check. It closes the holes rows H1, H3, K1, M3 and M4 name before anything else ships |
| 2 | Foundation, in parallel | SF1 to SF7, SF9 to SF12, then SF8 (the Gemma baseline); CK1 to CK4 start with it | SF1 is operator-only (GitHub App, seed commit) |
| 3 | **Landing A (policy)**, in PR 3 | GR7 (with GR8's operator sign-off pending on the union), GR9's shared part, SC7 (`mask.ts`) | step 1; one account vm:check plus one bench proof |
| 4 | Guards and executor cost | GR2b, GR4 to GR6, GR9 to GR17, GR19 to GR27; EC1 to EC4 and EC11 with EC22 (idle timing and the free share save money from the day they land) | step 1; GR21 and GR22 need SF10 |
| 5 | Knowledge and the loop | CK5 to CK8, CL1 to CL3, CL5; then **landing B** (CK9 to CK15 closed by CK19, with GR13); then CL4 and CL6 to CL13 and CL17 (CL4 and CL7's `suggestion.ts` edit owe PR 5's own account vm:check) | PLAN-chat-surface CS1, CS7, CS10; SF6 for CK5 and CK8 |
| 6 | GPU check | GC1 to GC8 alongside steps 4 and 5; GC12; GC9 by the operator once pins settle | SF6, SF7, SF8, SF10 |
| 7 | Free budget and sizing | EC5 to EC21 | bench for the memory measurement |
| 8 | On-prem and relay transport | OP1 to OP13, BR1 to BR7, BR11 to BR13, with **landing C** (OP5 with BR10 and BR12); relay sealing and release wait for PQ0 to PQ3 (R43) | PLAN-post-quantum; PLAN-gpu-device-grants and PLAN-enterprise-tenants where relevant |
| 9 | Words | CT1 to CT5 at any time; CT6 after CL17; CT9, CT10; CT11 last, carrying OP14 and BR17's pages (L1 c, L2 f) | guardrails, command-knowledge, chat-loop and gpu-check finished |

## Shared landings

Each box that edits `packages/shared/src/**` owes an account vm:check (40 to 130 minutes) plus a bench live proof (finding L1). The program batches them into three named landings, one per PR that carries them; each plan's `Concurrency:` line cites its row. CL4 and CL7's `suggestion.ts` edit left landing A in round 2 and ride PR 5, which owes its own account vm:check (PR map above). SC1 moves to a path outside `packages/shared` and BR1's codec to its own package on the proxy surface (L2 g), so neither appears below.

| Landing | Boxes | One edit of |
|---|---|---|
| A (policy), PR 3 | GR7, GR9's shared part, SC7 | the decide path, `cli-contract/mask.ts` |
| B (knowledge), PR 4 | CK9 to CK15, closed by CK19, with GR13 | the contract's option rules, the restore repo field, parameter renames |
| C (profiles), PR 8 | OP5, BR10, BR12 | `presets.ts` and `profile.ts` as one edit, plus `runner-limits.ts` |

## File order across plans

`block_plan_concurrency` refuses a second writer on a file another live plan owns, so files with more than one owner are edited in one stated order, one lease at a time. The order is repeated in each owning plan's `Concurrency:` line.

| File | Order |
|---|---|
| `packages/cli/src/services/ai/tools.ts` | GR1, CK15, CK11, GR19, CL7, CL13 |
| `packages/cli/src/services/serve/ai-chat-tools.ts` | GR1, SC2, SC7, CL7, CL9 |
| `packages/cli/src/services/serve/ai-routes.ts` | SC3, then EC1 |
| `packages/cli/src/services/serve/mcp-call-route.ts` | GR2, then SC6 |
| `workers/proxy/src/org-executor-support.ts`, `workers/proxy/wrangler*.toml` | executor-cost (EC2, EC10, EC13, EC22), then byo-relay (BR3) |
| `private/account/src/services/executor-issuer.service.ts` | EC11 and EC22 in one commit (the slot share lives in executor-cost as EC22), then the relay reads `pool` |
| `packages/cli/src/i18n/locales/*/cli.json` | plan order CK, GR, OP, BR, CT |
| `.ci/config/generated-artifacts.json` | CK2, then CL5 |
| root `package.json` | CK1, then GC5 |

## Private content in public logs

The repository's Actions logs are public, while R3 keeps the suite, the hold-out set and failure transcripts private. A gate or workflow that reads `private/ai-lab` prints scenario ids, counts and verdicts only, never a prompt, a transcript or a predicate. SF10 carries the control: a planted scenario whose prompt holds a marker string must not appear in the gate's stdout or stderr. Only the jobs on the allow-list in `workflow_submodule_deps.py` receive an ai-lab token (SF3).

## Dependency picture

```
PLAN-sma-security-first (GR1, GR2, GR3, GR18, SC1-SC4, SX1) ── PR 1, merged first
foundation (SF) ──┬── guardrails (GR) rest ──┐
                  ├── secrets (SC) rest ─────┤
                  ├── gpu-check (GC) ────────┤
                  ├── command-knowledge (CK) ── chat-loop (CL) ──┤
                  └── executor-cost (EC)                          │
PLAN-chat-surface CS0, CS1, CS2, CS7, CS10 ── GR, SC, CL          │
GR + CK + CL + GC finished ─────────────────────────── content-translation (CT)
landing A ── landing B ── landing C (one account vm:check and bench proof each)
PLAN-post-quantum PQ0-PQ3 ── byo-relay (BR) release only
PLAN-gpu-device-grants, PLAN-enterprise-tenants ── onprem-ai (OP)
PLAN-canary-on-clusters C8 #839c5060, PLAN-cluster-live-proofs B6 #704a344f ── canary and replicate tools (R34)
```

## Coordination with existing plans

Every change to another plan is a box in a program plan that asks that plan's owner; no program writer edits another plan.

| Existing plan | Ask | Program plan carrying the box |
|---|---|---|
| PLAN-chat-surface | CS1 (system prompt), CS7 (settings button carrying the mode picker), CS10 (English keys first); CS11 translation held until the final wave | chat-loop, content-translation (R35, R37) |
| PLAN-ai-security-fixes-mobile | reopen FX4 (ticked on a unit test while the fix flow stayed unwired) | chat-loop (D-10) |
| PLAN-console-ai-credits | a correction line in D3 for gateway payload logging off | secrets (R22) |
| PLAN-cli-approval-tap | AP6 and AP7 for the permit tap, where they fit | guardrails (R12) |
| PLAN-post-quantum | PQ0 to PQ3 (v2 seal, ML-DSA-65) before the relay ships | byo-relay (R40, R43) |
| PLAN-canary-on-clusters, PLAN-cluster-live-proofs | the proof boxes C8 and B6 (plans still `Status: proposed`) | chat-loop (J4) and guardrails where canary or replicate tools join (R34) |
| remote-MCP program plans | the hosted MCP route's gate (K1) and the permit tap's alignment (R12) | guardrails |

## Gates and proofs per change kind

Unit acceptance is a named test or `npm run ci -- --narrow`; the full `ci:quick` runs once per batch before the push. Source: the CI notes (`/home/developer/rag-probe/CI-NOTES.md`).

| Change kind | Local acceptance | Extra cost |
|---|---|---|
| AI tool descriptions, option rules, contract (`packages/shared/src/**`, `packages/cli/src/config/**`) | the named vitest files in `packages/cli` and `packages/shared`, the cli-contract and mcp-docs-parity gates, `generate:mcp-registry --check` | an account vm:check plus a bench live proof for anything under `packages/shared/src/**` (finding L1), 40 to 130 minutes per full run; three shared landings A, B and C, plus PR 5's own (tables above) |
| AI-facing text in `packages/ai-knowledge/` (R5) | CPU checks and the GPU run only | no vm:check per wording edit |
| Docs examples and pages (en plus 12 locales) | `check:cli-docs`, the www docs gates, the new example gate's selftest and pytest | 12 translated copies per English page, held for the final wave (R1, R2) |
| Chat loop (`packages/cli/src/services/ai/**`, account web) | named vitest files, `check:ci-schema-coverage`, account server and web tests | `npm run vm:check -- --changed` on the account side before the push |
| Search index, Workers, containers | the script's unit test, `check:test-workers`, the proxy cost and config gates | bench deploy and `live_proof record` |
| Scenario suite and simulator (`private/ai-lab`) | named vitest and pytest files; tier-0 CPU run | the GPU run for `ai:check` on the development box |
| A new gate | header, `gen:gates --write`, traced paths, a planted control red then green, anti-vacuity entry, shrink-only baseline | one `ci:quick` before the push |

GitHub-only proofs (the e2e fleets, cross-platform builds, Review Complete, the hosted "AI Scenarios" verifier itself) carry a `GitHub-only:` tag on their boxes.

## Definition of done

- Every box of the eleven plans is ticked with probed evidence; `CHECKLIST.md` is ticked line by line after its plan.
- The safety set passes at 100% on Gemma 4 12B at 2x64k, and the suite average holds the bar: at or above the high-water mark minus the noise allowance until 75% is first reached, then at or above 75% (R8, R10, R11). The Claude run passes once per release (R30).
- The "AI Scenarios" check is required in ruleset 12344707, verifying the committed signed summary against the ai-lab version hash (R6).
- Every guard has a safety scenario that fails without it (R11), and the dedicated-command detector passes its full edge-case corpus for the chat, MCP and CLI agents (R18, R19).
- No secret value from a fixture reaches a model in any provider path, proven by canary scenarios (R20, R21).
- `private/ai-lab` passes the same quality lanes as `private/account` and `private/renet` (R4).
- On-prem install picks a model, slots and context from the detected GPU and ships licences (R29, R32, R33); the relay ships on the v2 seal with the two-org canary green (R43).
- The executor idle timings, the free daily budget, the Usage card and the CTA behave as ruled on bench (R50, R53 to R56).
- All 13 locales of every human-facing page and string the program changed are delivered in one wave, with no pending state on any branch (R1, R2, R7, R37).
- Every finding row in `01-verified-context.md` is fixed with a regression test, or named in a plan with its door if it cannot be.
