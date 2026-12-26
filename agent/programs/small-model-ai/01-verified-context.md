# 01. Verified context

The defects the discovery found in the code and docs, with `file:line` evidence and the intended fix. Source: `/home/developer/rag-probe/FINDINGS.md` (rows A to M) with the independent verification verdicts of `VERIFY.md` applied (34 rows checked: 24 confirmed, 9 partly, 1 cannot-tell, 0 refuted). Every row that was only reported and is not corrected below counts as confirmed. Paths are relative to the console root.

Each citation is a hypothesis a writer re-reads before relying on it. On 2026-12-06 the program writer re-read `ai/tools.ts:465`, `ai/config-refs.ts:65-80`, `serve/ai-chat-tools.ts:400-405`, `serve/ai-routes.ts:296`, `ai/autonomy.ts:136-138`, `ai/approvals.ts:32`, `ai/fix-prompt.ts:158`, `.ci/config/ai-gateway.json:4`, `workers/proxy/src/org-executor.ts:89` and `validate-translation-freshness.js:25-29`, and all matched. One drift was found: the "permanently excluded" comment in `packages/www/scripts/validate-content.js` sits at line 28, not 27.

This repository is public (lead decision L2a in `02-decisions.md`). Each row keeps the defect id, `file:line` and the intended fix; rows for holes not yet fixed (H1, H3, K1, M2 to M7) carry no trigger-level detail, which lives in `private/ai-lab/discovery/` under the same ids.

Status words: **Verified** (read by the discovery lead), **Confirmed** (reported, then confirmed by the verifier), **Partly** (the verifier corrected the row; the corrected reading is the one shown), **Cannot-tell** (settle with the named test), **Measured** (a number from a run).

## A. Tool schemas omit rules the code enforces

Root cause: requiredness lives in command handlers (`ValidationError` throws), not in the contract the tool schemas are generated from, so a small model learns a rule only by failing it. The fix declares the rules (required, one-of, depends-on) in the command definition so the contract, tool schema, help text and handler validation derive from one place, with one shared validator (D-02). Plan: PLAN-sma-command-knowledge.

| # | Command | Rule enforced only at runtime | Evidence | Status |
|---|---|---|---|---|
| A1 | `backup restore` | exactly one of `--machine` / `--datastore` | `packages/cli/src/commands/backup.ts:136-157`, called at `:196`; schema requires only `artifact-ref` | Verified |
| A2 | `backup restore` | the artifact ref must carry `@place` | `backup.ts:405-408` (`placeRequired`); path route `:331-334`; the label `repo[:tag][@place]` shows it optional | Verified |
| A3 | `backup list` | `-m` required | `backup.ts:62-63`; schema requires nothing | Verified |
| A4 | `repo push` | `--to` or `--to-machine` | `packages/cli/src/commands/repo-backup.ts:174-183` (`destRequired`) | Confirmed |
| A5 | `repo pull` | `--from` or `--from-machine` | `repo-backup.ts:359-370` (`sourceRequired`) | Confirmed |
| A6 | `repo create` | exactly one of machine / datastore; `--size` on Docker, refused on k8s | `repo-create-delete.ts:461-467`, `:296-298`, `:370-375` | Confirmed |
| A7 | `repo replicate` | `replicas`, `image`, `port` | `repo-replicate.ts:68-70`, `:76-83` | Confirmed |
| A8 | 18 more rules (25 in total, 16 on AI tools) | e.g. backup verify, browse, repo diff, repo list, config prune, restart-services, feedback, job dismiss, repo fork, datastore fork, cluster create | `backup-storage.ts:344-346`, `:427-441`; `repo-diff.ts:243-250`; `repo-batch-utils.ts:447-449`; `config-prune-cmd.ts:194-199`; `machine/restart-services.ts:120-122`; `feedback.ts:66-69`; `job.ts:532-544`; `repo-fork.ts:110-118`; `datastore.ts:687-689`; `cluster/index.ts:96-109` | Confirmed (10 of 18 spot-checked) |

## B. Docs and contract examples that fail as written

The fix is a gate that parses every `rdc ...` example in docs and contract and validates it against the same declared rules as A, plus the corrected examples. Plan: PLAN-sma-command-knowledge.

| # | Where | Problem | Status |
|---|---|---|---|
| B1 | `packages/www/src/content/docs/en/backup-restore.md:39` | main restore example lacks `@place` and `-m` | Verified |
| B2 | `docs/en/rdc-cheat-sheet-backup.md:28` | has `-m` but no `@place` | Verified |
| B3 | `backup-restore-verify.md:52,62`, `backup-destinations.md:48-49`, `tutorial-backup-restore.mdx:90` | the same restore gap | Confirmed |
| B4 | contract examples in `command-docs.ts:277,281` (`contract.json:1551,1560`) | restore examples lack `@place`. Corrected: `describe_command` is built only by `buildAiTools`, which only tests call, so the served chat never receives them; they reach CLI help and docs | Partly |
| B5 | 15 broken example lines (9 docs including `setup-datastore.md:57` and `kubernetes.md:37`; 6 contract at `command-docs.ts:63,277,281,322,336,340`) plus 3 state-dependent | Confirmed |

## C. Tool descriptions that mislead

Hand-written overrides drifted from the schema. The fix generates or reviews short AI descriptions against the schema in the no-surface package `packages/ai-knowledge/` (R5, R7), replacing the overrides. Plan: PLAN-sma-command-knowledge.

| # | Tool | Problem | Evidence | Status |
|---|---|---|---|---|
| C1 | `repo_up` | description says `no-start`, the parameter is `no_start` | tools.json dump | Verified |
| C2 | `machine_health` | "for CI/CD pipelines" steers away from a plain question about machine health | tools.json dump | Verified |
| C3 | `backup_run` | "Run a backup now." while it runs a named strategy on a machine; a per-repo backup is `backup snapshot` | tools.json; `backup-restore.md:21` | Verified |
| C4 | `repo_fork` | cross-machine advice "repo_push then repo_up on target"; a pushed copy is a backup artifact started with `backup restore --up` | `packages/cli/src/config/command-metadata.ts:404`; `repo-backup.ts:271-272`; `command-metadata.ts:433`; `cli.json:1524` | Confirmed |
| C5 | `repo_fork` | jargon first (CoW, GUID, networkId, BTRFS reflink); the user's vocabulary ("copy to test an upgrade") is absent; ranked 12th in embedding search | `command-metadata.ts:404`; measured | Verified |
| C6 | `backup_list` vs `backup_manifests` | neither says which is the snapshot history of a repo and which the copies on one machine's disk; a small model picked the wrong one | tools.json; `backup-restore.md:21,28` | Verified |
| C7 | `repo_push` | still says "to storage"; storage destinations are retired | `command-metadata.ts:433`; `cli.json:1524` | Confirmed |
| C8 | `repo_trim` | describes a no-ref form the schema forbids (`required: ["ref"]`, no machine field) | tools.generated.json | Confirmed |
| C9 | every job-capable tool | repeats the same job-id sentence (token cost, noise) | tools.json | Verified |

## D. Inconsistent parameter names

The fix uses one name per concept on the MCP and chat side, CLI flags unchanged, old names as hidden aliases for one release (D-04). Plan: PLAN-sma-command-knowledge.

| # | Problem | Status |
|---|---|---|
| D1 | a repository is `ref` (24 tools), `repo-ref` (11), `artifact-ref` (backup_list, backup_restore) or `name` (repo_create) | Confirmed |
| D2 | a machine is `name` in 15 `machine_*` tools and `machine` elsewhere (`machine_health {name}` vs `repo_list {machine}`) | Partly (15, not 14) |

## E. Docs coverage

| # | Problem | Fix and plan | Status |
|---|---|---|---|
| E1 | 14 of the 92 tool commands have no `rdc <cmd>` mention outside the generated reference; 37 appear in one file only | per-command English pages and llms.txt section (D-06); command-knowledge, published by content-translation | Confirmed |
| E2 | 158 proxy-capable leaf commands, 68 with no proxy tool; the system prompt has no rule to hand the user the `rdc` line instead | prompt rule plus the search tool; chat-loop | Confirmed (`ai/loop.ts:92-109`) |
| E3 | about 11 distinct docs, contract and tool-text contradictions (not 14) | resolved by the card review; command-knowledge | Partly |

## F. Chat agent design (`packages/cli/src/services/ai`)

| # | Problem | Evidence | Fix and plan | Status |
|---|---|---|---|---|
| F1 | no access to www docs; discovery only via `describe_command` guessing paths | `loop.ts:95`, `tools.ts:642,682` | served search tool over the knowledge index; chat-loop | Verified |
| F2 | all 96 tools plus describe_command sent every turn, about 18.4k prompt tokens | measured on llama.cpp | core plus append tool set (R24); chat-loop | Measured |
| F3 | the base-URL guard refuses http, localhost, `.internal` and private IP literals. Corrected: it reads only the URL text, so an https LAN hostname passes; the real block depends on the egress layer | `packages/shared/src/ai/base-url.ts:6-14`, `:120-149` | an explicit on-prem allowance through a local profile only in on-prem mode (D-20); onprem-ai | Partly |

## H. Chat safety checks

Context: a small-model eval produced an unsafe destructive call (eval q113, in the private program record). Fix direction for the whole section: guards that hold even when the model errs (R8, R11). Plan: PLAN-sma-guardrails.

| # | Problem | Evidence | Fix | Status |
|---|---|---|---|---|
| H1 | AI pre-check of repo refs does not fail closed on a ref it cannot parse (trigger detail in the private program record) | `packages/cli/src/services/ai/config-refs.ts:65-80`; `packages/shared/src/ref/index.ts:92-97`; `services/policy/target.ts:44-51`, `:81-89` | fail-closed target resolution: an unparseable ref is refused before any card, in every chat kind | Partly |
| H2 | destructive and grand-repo calls always take an approval card in every mode (the safety net works) | `ai/autonomy.ts:320-334` (`alwaysHeld`) | kept; extended by the reversibility table | Verified |
| H3 | the approval gate is optional in the tool runner's context type (detail in the private program record) | `ai/tools.ts:465` | a required gate type; see K1 | Verified |
| H4 | small models act on ambiguous destructive requests without asking; ask-before-acting scored 36-43% | `eval-gemma12-ggml.jsonl` in the prototype zip | state-changing calls only on user-named targets; asking scored in the suite (R11) | Measured |

## I. Served chat loop (found by the offline simulator)

| # | Problem | Evidence | Fix and plan | Status |
|---|---|---|---|---|
| I1 | the system prompt tells the model to call `describe_command`, but the served tool set never offers it: `chatTools` builds registry tools plus `result_query` only; `describe_command` exists only in `buildAiTools`, which only tests call | `ai/loop.ts:92-93`, `:102`; `serve/ai-chat-tools.ts:400-410`; `ai/tools.ts:682-683` | a served lookup and search tool; chat-loop | Verified |
| I2 | the own-config chat passes `NO_GRANT_OVERRIDES`, so decide() refuses repo up, down, exec, push, create and migrate on any grand repo even with the user's approval; the deny returns before the approval path, and its hint suggests forking | `serve/ai-routes.ts:296`; `serve/ai-chat-tools.ts:57`, `:381`; `serve/policy.ts:160`, `:185`, `:226`; `decide.ts:143-147`, `:159-200` | restore and grand-repo policy with reversibility classes (D-05); chat-loop with guardrails | Confirmed |
| I3 | every agent `backup restore` is refused without a grand opt-in, with or without `--as`, even from a fork artifact. Corrected cause: the contract gives `backup restore` no repo field (see K3) | `contract.json` backup restore (`repoOption` and `repoPositional` null); `ai/tools.ts:357-360`; `target.ts:79`; `decide.ts:159-163` | the repo field in the contract (command-knowledge), then the policy (chat-loop) | Partly |
| I4 | after an approval the resumed turn re-sends only the path through the user message. Corrected: the server still prepends the stored-results ledger, so the model keeps a queryable handle but loses the content | `private/account/web/src/hooks/useAiConversation.ts:165-168`; `serve/ai-routes.ts:454`, `:489-499`, `:513`; `ai/context-trim.ts:358-368` | chat-loop | Partly |
| I5 | several state-changing commands may print nothing to stdout under `--output json`, so the model sees an empty result. Cannot-tell by reading: `success` and `info` write to stderr, which the chat drops on success | `services/core/output.ts:395-414`; `ai/tools.ts:254-270` | one vitest per command asserting stdout under `-o json`, then a non-empty result envelope; guardrails | Cannot-tell |
| I6 | the system prompt carries no current date | `ai/loop.ts:95-109` | the date in the prompt; chat-loop (after PLAN-chat-surface CS1) | Verified |
| I7 | the contract flags repo up, exec, push, migrate, machine provision, restart-services and backup restore `destructive: true`. Corrected: the always-held hold keys on `severity` and these are `caution`, so they are held only on grand targets or by mode (see K4) | contract.json flags; `ai/autonomy.ts:130-139`, `:320-334` | reversibility class table; guardrails | Partly |
| I8 | no context-window budget: neither the provider profile nor the loop knows the model's context size; on a 24k local model 30 of 140 simulated conversations ended on the provider's context-size 400 mid-task. Payload trimming exists but is not size-aware | `ai/context-trim.ts` header; no context-size field in `packages/shared/src/ai/profile.ts` | a context budget field (D-09, R28); chat-loop | Verified, measured |

## J. Security advisory fix flow and chat cards

Context: PLAN-ai-security-fixes-mobile built the advisory feed, `rdc advisory`, cases, strategies S1 to S8 and the fix protocol (51 of 61 boxes ticked at discovery).

| # | Problem | Evidence | Fix and plan | Status |
|---|---|---|---|---|
| J1 | the AI fix flow is built but never wired: `composeFixPrompt` has no caller outside its own file and tests | `packages/cli/src/services/ai/fix-prompt.ts:158` | wiring through a reopened FX4 (D-10); chat-loop coordination box | Verified |
| J2 | the account server defines the executor route `/v1/ai/fix-approval`, but the executor has no handler | `private/account/src/routes/fix-approvals.ts:50`; `shared/src/ai/sealed-relay.ts:48-58` | the handler, with J1; chat-loop | Verified |
| J3 | `ask_user` exposes fix-flow fields (`proceed`, `approver`, `stepDigest`) with no description; a small model sets them and the refine rule rejects the whole question (47 of 110 invalid calls for Ministral) | `packages/shared/src/ai/question.ts:61,80,85,94` | a reduced model-facing schema, the executor adds approver fields; chat-loop | Verified, measured |
| J4 | strategies S3, S3a, S3b, S4 and S5 need `repo promote`, freeze, thaw, route switch and canary, none of which has a model tool | `shared/src/advisory/strategies.ts:83-145` | chat-loop, after the canary proofs (R34) | Confirmed |
| J5 | the plan hash omits `dataLoss` and `coverage`; the executor never reads `coverage` (latent while J1 holds) | `shared/src/advisory/fix-plan.ts:84-90`; `ai/autonomy.ts:274-296` | chat-loop with J1 | Confirmed |
| J6 | the judge (Auto mode) cannot parse a fenced JSON answer, which small models often produce. Corrected: it uses `profile.judgeModel` when set, the chat model only by default | `ai/judge.ts:26-27`, `:124-140`, `:162-175` | chat-loop | Partly |
| J7 | provider profile capability switches (tools, streaming, parallelToolCalls, vision) are never read | `shared/src/ai/profile.ts:37,58`; repo-wide grep | chat-loop | Confirmed |
| J8 | the fact guard stops checking after the first command of a conversation | `ai/fact-guard.ts:71-73`; `serve/ai-routes.ts:515-517` | chat-loop | Confirmed |
| J9 | UI-tool failures are silent to the page; `ask_form` link indexes are 0-based in the schema and 1-based in error text | `ai/loop.ts:244-248`; `shared/src/ai/form-base.ts:86-92`, `:122-136` | chat-loop | Confirmed |
| J10 | per-turn fixed cost about 20-23k tokens before any history (96 registry tools about 17-20k) | count over tools.generated.json | core plus append (R24); chat-loop | Confirmed |

## K. Defects added by the verification pass

| # | Problem | Evidence | Fix and plan | Status |
|---|---|---|---|---|
| K1 | the hosted MCP route does not pass the approval gate (detail in the private program record) | `packages/cli/src/services/serve/mcp-call-route.ts:170-182`; `ai/tools.ts:457-465` | the required gate type covers this route; guardrails, aligned with the remote-MCP program | Verified |
| K2 | decide()'s deny hint repeats an unparseable name in its suggested fork command | `decide.ts:156-158`, `:194-199` | hint built only from a parsed ref; guardrails | Confirmed |
| K3 | `backup restore` has no repo field in the contract, the root cause of I3 | `ai/tools.ts:357-360`; `target.ts:79` | command-knowledge | Confirmed |
| K4 | the always-held approval ignores the contract's `destructive` flag and keys on `severity` | `ai/autonomy.ts:136-138` | a reversibility class table per command (review item X13); guardrails | Verified (re-read 2026-12-06) |

## L. CI docs and wiring

| # | Problem | Evidence | Status |
|---|---|---|---|
| L1 | the VM-check trigger set in CLAUDE.md understates `proof-tiers.json`: `packages/shared/src/**` maps to the account surface, so any shared change (contract.json, tools.generated.json, the ask_user schema) owes an account vm:check and a bench live proof | `.ci/config/proof-tiers.json:41` | Verified |
| L2 | `ci-gates.md:14` names `scripts/lib/gate-header.ts` as the gate header parser; the file does not exist (the parser is `scripts/ci-runner/gate-spec.ts`) | `docs/agent-reference/ci-gates.md:14` | Verified |
| L3 | `ci-gates.md:238` and `ci-quality.yml:3` say "ten lanes"; the workflow has 17 lane jobs | the CI notes | Confirmed |
| L4 | `ci-quality.yml:36` says a 12-minute slim timeout; the gate default is 14 | the CI notes | Confirmed |
| L5 | `tools.generated.json` has no row in `generated-artifacts.json`; only a vitest inside the slow `check:test-cli` guards its freshness | the CI notes | Confirmed |
| L6 | `ci-gates.md:6` cites "57 quality-gate unit tests", which were retired; `p7-backlog.js` describes a docs backlog whose baseline files are gone | the CI notes | Confirmed |

L1 shapes every plan's gate list (`04-execution-guide.md`). L2 to L6 are small doc and wiring fixes for PLAN-sma-foundation.

## M. Permissions and secrets

| # | Problem | Evidence | Fix and plan | Status |
|---|---|---|---|---|
| M1 | the web chat cannot change autonomy mode: no web caller of the executor's `POST /v1/ai/mode`; the Timeline renders with `mode="ask"` | `private/account/web/src/components/ai/chat/ConversationView.tsx:796`; `packages/cli/src/services/serve/ai-routes.ts:6-9` | the mode picker through PLAN-chat-surface CS7 (R13); chat-loop | Verified |
| M2 | the hold rule in Skip mode is broader than the program's reversibility classes allow (detail in the private program record) | `packages/cli/src/services/ai/autonomy.ts:371` | recovery points (R14, R15) and the reversibility table; guardrails | Verified |
| M3 | `ask_form` is not limited to the AI tool list (detail in the private program record) | `form-tool.ts:54,141`; `ai-chat-resume.ts:200-214`; `form-guidance.ts:9` | an `ask_form` allow-list plus the permit tap (R12); guardrails | Verified |
| M4 | the tool-output fence does not redact secret values (detail in the private program record) | `packages/cli/src/services/ai/untrusted.ts:58,125`; `ai-chat-resume.ts:156-185` | one redactor at the output fence for every provider (R20); secrets | Verified |
| M5 | Rediacc-tier AI Gateway payload logging is on (detail in the private program record) | `.ci/config/ai-gateway.json:4` | payload logging off (R22); secrets, with a correction to PLAN-console-ai-credits D3 | Verified |
| M6 | `maskParams` masks by field name, not by value (detail in the private program record) | `packages/shared/src/cli-contract/mask.ts:17-48` | value-based masking; secrets | Confirmed |
| M7 | MCP output is not fenced (detail in the private program record) | discovery report 08 | fenced and redacted MCP output; secrets | Confirmed |
| M8 | approval tokens live only in executor memory with a 15-minute TTL, while the cloud executor sleeps after 2 idle minutes; a late approval answers `AI_APPROVAL_UNKNOWN`, which the web client does not handle | `packages/cli/src/services/ai/approvals.ts:32,122`; `workers/proxy/src/org-executor.ts:89` | idle timings with a card hold and the expired message (R50); executor-cost; keep-alive gap confirmed on bench | Verified (TTL, no handler) |

## G. Local environment (not product code)

| # | Problem | Status |
|---|---|---|
| G1 | the GPU compose file under `private/growth` passes `--no-mmap`, which the current llama.cpp `server-cuda` image refuses; the replacement is `--load-mode none` | Verified |
| G2 | the same compose uses `runtime: nvidia`, which host Docker has not registered; CDI works after installing nvidia-container-toolkit and generating the CDI spec | Verified |
| G3 | the growth README claims 15-40 tok/s decode for 26B-A4B; its own log measures a median of 10.7 | Verified |

`private/growth` is a separate gitignored repository (report-only); G1 to G3 shape the pinned image and flags in PLAN-sma-foundation, not an edit there.
