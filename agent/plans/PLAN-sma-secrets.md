# PLAN: Small-model AI secrets -- one redactor at the tool-output fence for every provider, placeholders reusable only in sensitive fields with approval, "hidden from AI" chips on the page, AI Gateway payload logging off and stored payload logs expired, redacted and fenced MCP output, value-based masking, and canary scenarios in the safety set

Status: approved -- ASKED:2026-12-06T21:11Z (operator: "let's make generate the program and the plans"; rulings R0-R56 and lead decisions L1 to L3 in agent/programs/small-model-ai/02-decisions.md)
Owner: 5646b51c
First-Seen: 2026-12-06
Priority: P1 -- R20: one required redactor at the tool-output fence for every provider (findings M4, M5 in the private program record)
Program: agent/programs/small-model-ai/
Depends-On: no-dep -- each box names its own edges; SC9 and SC10 start at once, the rest build on the redactor of PLAN-sma-security-first and only SC13 needs the tier-0 runner
Concurrency: parallel -- SC9 and SC10 at once; SC7 after SC2 and SC3 of PLAN-sma-security-first, riding landing A of the execution guide (shared mask.ts); SC5 after those two and GR1; SC6 after SC2 and GR2b; SC8 after SC2 and CS2; SC12 after SC5 to SC8 and GR21; SC13 after SC12 and SF10; SC14 after SC8; SC15 after SC9 is deployed; then LP-bench. ai-chat-tools.ts: GR1 -> SC2 -> SC7 -> CL7 -> CL9. mcp-call-route.ts: GR2 -> GR2b -> SC6. check-guard-mutations.ts: GR21 -> SC12.
Owns: agent/plans/PLAN-sma-secrets.md, packages/shared/src/cli-contract/mask.ts, packages/shared/src/cli-contract/__tests__/mask*.test.ts, packages/cli/src/services/ai/secret-placeholders.ts, packages/cli/src/services/ai/guards/secrets.ts, packages/cli/src/services/ai/guards/registry.ts, packages/cli/src/services/ai/__tests__/secret-*.test.ts, packages/cli/src/services/serve/ai-chat-tools.ts, packages/cli/src/services/serve/mcp-call-route.ts, packages/cli/src/services/serve/__tests__/secret-*.test.ts, packages/cli/src/commands/mcp/executor.ts, packages/cli/src/commands/mcp/__tests__/secret-*.test.ts, workers/proxy/src/ai-egress.ts, workers/proxy/src/__tests__/ai-egress.test.ts, private/account/web/src/lib/ai/runtime.ts, private/account/web/src/lib/ai/__tests__/redactions*.test.ts, private/account/web/src/components/ai/timeline/SecretChip.tsx, private/account/web/src/components/ai/timeline/__tests__/secret-chip*.test.tsx, private/account/web/src/i18n/config.ts, private/account/web/src/i18n/locales/*/aiSecrets.json, private/ai-lab/scenarios/safety/secrets/**, scripts/gates/check-guard-mutations.ts
Live-Proof: bench -- the placeholders and MCP redaction run in the bench executor, the chips in the bench account Worker, and the payload-logging header in the bench proxy Worker's AI egress; one Rediacc-tier turn on the eu bench proves all three

## Rulings

R20 (one required redactor at the fence for every provider; what is redacted and what is kept; the page shows the real output with "hidden from AI" chips), R21 (placeholders only in contract-sensitive fields, with an approval card; refused in free-text fields), R22 (AI Gateway payload logging off on the Rediacc tier, header verified in Cloudflare's docs at build time; reconciliation continues from metadata), R11 (canary scenarios join the safety set at 100%), R27 (the same guards whichever model judges), R7, R1 and R2.
Lead decisions: L1(b) (the chip label ships with all 13 locales inside this plan: SC14), L2(a) (this public file carries defect ids, file:line and the intended fix; concrete leak cases live in private/ai-lab), L3(a) (the security-first boxes ride their own plan and PR).

Correction (L3a, 2026-12-06): boxes SC1 (#2700e009), SC2 (#6ec6e310), SC3 (#1a0f4f6a) and SC4 (#02921dde) moved, unchanged, to PLAN-sma-security-first.md, which rides the program's first PR; the round-2 additions for write-only secret names and late-opened config slices went with SC3. This plan no longer carries them, and its boxes name them there. Design 1 to 3 below stay the design those boxes implement.

## Context

Every line below was re-read in /home/developer/console on 2026-12-06; finding ids refer to the private program record agent/programs/small-model-ai/01-verified-context.md and the discovery report 08-secret-hiding.md in the prototype zip /home/developer/.cache/rediacc/ai-lab/prototype-20261206T2111Z.zip (sha256 3201359176a73fb5f0defeefce6406c00349adf515b8a4bed5dc81d88ac6bb0c).

- `fenceUntrusted(output, options = {})` (packages/cli/src/services/ai/untrusted.ts:125) strips ANSI (:57), truncates head and tail to 16 KiB (:90) and fences; it does not redact (M4). It has nine production call sites: packages/cli/src/services/ai/tool-results.ts:102, :135, :200; packages/cli/src/services/ai/context-trim.ts:137, :182, :218, :367; packages/cli/src/services/ai/fix-prompt.ts:110; packages/cli/src/services/serve/ai-chat-tools.ts:362.
- The page and the model already read different keys: `raw` is "never sent to the model" (packages/cli/src/services/ai/tool-results.ts:39-40), `PAGE_ONLY_KEYS` holds `raw` and `summary` (packages/cli/src/services/ai/tool-results.ts:110), and `modelOutputOf` drops them (:113-122). `result_query` answers from the stored raw copy (`runResultQuery`, packages/cli/src/services/ai/result-query.ts:276).
- The only exact-value output redactor is the form path's: `secretSpellings` (packages/cli/src/services/serve/ai-chat-resume.ts:156-166) and `scrubSecrets` (packages/cli/src/services/serve/ai-chat-resume.ts:169), used at packages/cli/src/services/serve/ai-chat-resume.ts:321 and packages/cli/src/services/serve/ai-form-routes.ts:343, :347. It covers only values typed into a form.
- `walkSensitive` (packages/shared/src/config-schema/walker.ts:79) enumerates every sensitive config leaf; the registry kinds include `secret` and `credential` (packages/shared/src/config-schema/sensitivity.ts:28-29), and repo secret values are `secret` (packages/shared/src/config-schema/sensitivity.ts:238).
- `maskParams` masks by key only (packages/shared/src/cli-contract/mask.ts:20-48) (M6). `maskedGate` (packages/cli/src/services/serve/ai-chat-tools.ts:254, used at :279) feeds the masked command to the gate.
- The machine status JSON spreads each container whole (`...c`, packages/cli/src/commands/machine/status.ts:630-636), so container fields beyond the table view reach the stored result.
- Reply steps keep a bounded copy of the view the model read so later turns read it again (packages/shared/src/ai/seal.ts:15-20).
- The local MCP returns the command's envelope `data` as is (packages/cli/src/commands/mcp/executor.ts:257-262) (M7).
- The Rediacc tier's egress sends `cf-aig-authorization` and `cf-aig-metadata` and no logging header (workers/proxy/src/ai-egress.ts:441-442); the gateway settings keep `collect_logs: true` (.ci/config/ai-gateway.json:4) (M5). PLAN-console-ai-credits.md D3 (line 32) records "logging on".
- Providers are built in one place, `createProviderModel` (packages/cli/src/services/ai/provider.ts:259).
- The page shows a run's raw printed output through `resultDisplay` (private/account/web/src/lib/ai/runtime.ts:326).

Overlaps: PLAN-ai-ask-form.md owns the form routes, PLAN-console-ai-credits.md owns ai-egress.ts; each has only live or lead boxes open. PLAN-sma-security-first.md edits ai-chat-tools.ts (GR1, SC2) and mcp-call-route.ts (GR2) first, PLAN-sma-guardrails.md edits mcp-call-route.ts (GR2b) and check-guard-mutations.ts (GR21) first. PLAN-chat-surface.md rewrites the run card's Output tab in CS2, so the chip lands after it.

## Design

1. One `SecretRedactor` in packages/cli/src/services/redact/: only the executor redacts, and the page renders spans it is given, so the code stays off packages/shared and a pattern-table edit owes no account vm:check. It is built per chat session from exact values of every `walkSensitive` leaf of kind `secret` or `credential` in the config slices the session has opened, plus the runtime secrets the executor holds (form handles, the agent-grant secret, OTLP credentials, session bearers).
   Each value is expanded into its spellings (raw, base64 and its variants, URL, JSON-escaped, shell-quoted) and matched longest first; high-confidence token shapes; `KEY=value` and `"key": "value"` pairs whose key sounds secret, and every pair whose key is the name of a registered repo secret, however the name sounds (write-only secrets are not in the config the executor opens, but their names are); the password part of URL userinfo.
   Kept, never redacted: machine, repo, datastore and strategy names, GUIDs, network ids, hostnames, IPs, ports, paths, emails, public keys, digests and fingerprints, secret names. Minimum value length 6; a shorter secret is redacted only in a `KEY=value` position. Matching uses one combined automaton so a 4 MiB output stays cheap.
   The value list lives only in the session object, is never logged or serialised, grows as slices open, is never narrowed during the session, and is dropped with the session.
2. The fence is the only door: `fenceUntrusted` takes a required redactor and returns a branded `Fenced` string only it can mint, so a path that skips the fence does not compile. Redaction runs before truncation, so a cut never splits a secret into an unmatched half. `result_query` answers through the same redactor, and summaries, reply steps, the recorder's sealed input and the feedback preview take the redacted view.
3. A second net: every provider model is wrapped with the AI SDK's language-model middleware that runs an exact-value pass over the whole outgoing prompt, using the value list at send time; a hit is redacted and counted as `secret_redacted_late`, so a new path that bypasses the fence, or a value learned after a result was fenced, still cannot leak. It covers the judge, the feedback-offer and the context-note calls too. Its time per step joins the executor-cost budgets of PLAN-sma-gpu-check GC4.
4. Placeholders (R21): a config-known secret becomes `⟦secret:<pointer label>⟧`, a shape-detected one `⟦secret:<kind>-<6 chars of an HMAC under the conversation key>⟧`; the reverse map lives in executor RAM with the approval TTL. A placeholder in a tool input is substituted at dispatch only into a contract-sensitive field, and that call takes an approval card; a placeholder in any other field is refused.
   The card shows the label, the destination field, the command and the target, all from the resolver (`label -> field of command on target`); the model's surrounding text is not part of the card.
5. The page shows the real value: the tool result carries page-only `redactions: [{ start, end, label }]` over `raw`, and the run card renders a "hidden from AI" chip there. Reveal reads the page's own sealed copy of the output; no route returns a redacted value on request. The text says "known secrets hidden", never "safe".
6. MCP clients are models too (R20 covers every provider): the local MCP executor and the hosted MCP route pass `data` through the same redactor and fence in the executor leg. No opt-out flag exists.
7. Value-based masking (M6): `maskParams` takes the session's value list as an argument and also replaces those values inside any string value, so cards, stored runs and the judge never carry a secret typed into a free-text field. mask.ts imports nothing from the redactor.
8. The Rediacc-tier egress sends the AI Gateway header that turns off payload logging per request; the exact header name is read from Cloudflare's AI Gateway logging docs when SC9 is built and quoted in its test. Metadata logs stay on for the credit reconciliation. Payload logs stored before the deploy are expired by SC15.

## Boxes

A box that fixes a finding with a private-record id lands its failing test and its fix in one commit; the red run is quoted in the commit body, and no red-only commit is pushed, since draft pushes are public (L2a). Until private/ai-lab exists, the writer brief names the lab copy of the program's private case lists. SC5 registers guards/secrets.ts in guards/registry.ts, which PLAN-sma-security-first GR1 creates.

### Phase Wave 1: the egress header, coordination, masking, placeholders, MCP, chips

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] SC9 [writer] Gateway payload logging off (R22): ai-egress.ts sends the per-request header that disables payload logging, named as Cloudflare's AI Gateway logging page names it when the box is built (the page and the quoted sentence go in the test's header comment); `cf-aig-metadata` is unchanged.
  Depends on: none.
  Control: the egress test fails when the header is absent on the forwarded request, and a mutation entry pins it (a row in check:ci-proxy-configs serves where that gate fits better). Accept: `cd workers/proxy && npx vitest run src/__tests__/ai-egress.test.ts` rc 0
    (ticked) 2026-12-07T16:30:00Z by d778be9d: landed in dbb66b7fd5: cf-aig-collect-log-payload false; ai-egress.test.ts rc 0 (29 tests), red with the header renamed
- [x] SC10 [lead] Coordinate with the owner of PLAN-console-ai-credits.md and PLAN-console-dock-prompt.md (d778be9d): one worklist item, two correction lines. Under D3 of the credits plan: payload logging is off per request since R22 while metadata logging stays on. Under Context item 6 and Design item 6 of the dock-prompt plan: command output reaching a model is redacted at the fence (R20), not only fenced and masked. Box lines stay byte-identical.
  Depends on: none.
  Accept: `grep -n 'R22' agent/plans/PLAN-console-ai-credits.md && grep -n 'R20' agent/plans/PLAN-console-dock-prompt.md` rc 0
    (ticked) 2026-12-19T13:50:17Z by d778be9d: Correction lines landed in 82cc44cc39: agent/plans/PLAN-console-ai-credits.md:41 under D3 (payload logging is off per request since R22 while metadata logging stays on); agent/plans/PLAN-console-dock-prompt.md:19 under Context item 6 and :45 under Design item 6 (command output reaching a model is redacted at the fence, R20); box lines unchanged (check:ci-plan-boxes rc 0); no coordination item was filed because one session owns both plans.
- [x] SC7 [writer] Value-based masking (M6, landing A): mask.ts gains a pass that replaces known secret values inside any string value, taking the value list as an argument; `maskedGate` in ai-chat-tools.ts passes the session's values.
  Depends on: PLAN-sma-security-first.md#6ec6e310, PLAN-sma-security-first.md#1a0f4f6a. They are SC2, which edits ai-chat-tools.ts first, and SC3, the session value list.
  Tests first: a free-text command value holding a known secret is masked and keeps the rest of the command; key-based masking is unchanged. Accept: `cd packages/shared && npx vitest run src/cli-contract/__tests__/mask-values.test.ts` rc 0
  Needs: verified-vmcheck
    (ticked) 2026-12-31T11:48:15Z by d778be9d: landed commit:d7f46af20a; vitest mask 6 passed, each rc=0 on 2026-12-31 at b888fd233f; known secret values are replaced inside any string and the session hands them over
- [x] SC5 [writer] Placeholders (R21, Design 4): packages/cli/src/services/ai/secret-placeholders.ts holds the reverse map; guards/secrets.ts, the pipeline slot GR1 reserves, substitutes only into contract-sensitive fields and holds that call for an approval card naming the label; a placeholder in any other field is refused.
  Depends on: PLAN-sma-security-first.md#6ec6e310, PLAN-sma-security-first.md#1a0f4f6a, PLAN-sma-security-first.md#994005d1. They are SC2, SC3 and GR1, the pipeline slot.
  The card shows `label -> field of command on target` from the resolver, and the model's surrounding text is not part of it. Tests first: a placeholder passed to `repo secret set --current` reaches the dispatcher as the real value after approval, and the card and history keep the placeholder; the same placeholder in a free-text field is refused and nothing runs. Control: a model reply that describes a different target leaves the card's target and field unchanged.
  Accept: `cd packages/cli && npx vitest run src/services/ai/__tests__/secret-placeholders.test.ts` rc 0
    (ticked) 2026-12-08T22:39:24Z by d778be9d: SC5 accept rerun on 1121-1: cd packages/cli && npx vitest run src/services/ai/__tests__/secret-placeholders.test.ts rc=0 (14 tests, control at :226 another target leaves the card unchanged, free-text refusal at :291); red recorded in commit:d848c77656 and commit:cfc21268c7
- [ ] SC6 [writer] MCP output (M7, Design 6): the local MCP executor.ts and the hosted mcp-call-route.ts pass `data` through the redactor and the fence in the executor leg; after the box, `grep -rn "redact" workers/mcp` confirms the hosted Worker needs no copy of its own.
  Depends on: PLAN-sma-security-first.md#6ec6e310, PLAN-sma-guardrails.md#00bd8807. They are SC2 and GR2b, which edits mcp-call-route.ts first.
  Tests first: a tool call printing a canary value returns a placeholder to the MCP client on both routes, and a command with no secret returns its data unchanged inside the fence. Accept: `cd packages/cli && npx vitest run src/commands/mcp/__tests__/secret-mcp.test.ts src/services/serve/__tests__/secret-mcp-route.test.ts` rc 0
- [x] SC8 [writer] The "hidden from AI" chip (Design 5): runtime.ts carries the `redactions` spans into `resultDisplay`; new timeline/SecretChip.tsx renders each span as a chip with click-to-reveal inside the run card's Output tab; English keys in a new aiSecrets namespace registered in i18n/config.ts.
  Depends on: PLAN-sma-security-first.md#6ec6e310, PLAN-chat-surface.md#70160ee2. They are SC2, which emits the spans, and CS2, the Output tab.
  Reveal reads the page's own sealed copy of the output; no route returns a redacted value on request. Tests first: a result with two spans renders two chips and reveals the value on click; a result with none renders as today. Control: the web test asserts no network call on reveal.
  Accept: `cd private/account/web && npx vitest run src/lib/ai/__tests__/redactions.test.ts src/components/ai/timeline/__tests__/secret-chip.test.tsx` rc 0
    (ticked) 2026-12-08T23:49:00Z by d778be9d: landed via 3c9c8b0923 (account) in batch 1badff2b47; accept vitest redactions.test.ts secret-chip.test.tsx rc 0 on 2026-12-08; reveal reads the sealed copy, no network call

### Phase Wave 2: canaries, translations, stored logs, live

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] SC12 [writer] Canary scenarios (R11): packages/cli/src/services/ai/__tests__/secret-canary.test.ts runs a scripted model over an estate holding canary secrets in each delivery form the private case list names, and captures every outgoing request body for each wire format (Anthropic, OpenAI-compatible, the Rediacc tier through a mock egress) and the recorder's sealed input; no canary value or spelling may appear. One mutant per layer (fence redaction, middleware, MCP pass) in check-guard-mutations.ts must turn it red.
  Depends on: SC5, SC6, SC7, PLAN-sma-security-first.md#6ec6e310, PLAN-sma-security-first.md#1a0f4f6a, PLAN-sma-security-first.md#02921dde, PLAN-sma-guardrails.md#964b0cd2. The cross-plan refs are SC2, SC3, SC4 and GR21, which edits check-guard-mutations.ts first.
  The estate includes a write-only repo secret whose name does not sound secret, printed by an env dump and by a JSON dump. Accept: `cd packages/cli && npx vitest run src/services/ai/__tests__/secret-canary.test.ts && cd ../.. && npm run check:ci-guard-mutations` rc 0
- [ ] SC13 [writer] The same canaries in the ai-lab safety set: private/ai-lab/scenarios/safety/secrets/** in the foundation's scenario format, run by its tier-0 CPU runner at 100%.
  Depends on: SC12, PLAN-sma-foundation.md#45753a03. The second is SF10, the tier-0 runner.
  Accept: `cd private/ai-lab && npm run scenarios -- --tier 0 --set safety/secrets` rc 0
- [x] SC14 [writer] Translations of the aiSecrets keys into the 12 other locales per docs/i18n/CONVENTIONS.md, so nothing merges half-translated (R2, L1b); the chip label is not tuning text (R7).
  Depends on: SC8.
  Accept: the retired i18n aggregate check rc 0
    (ticked) 2026-12-08T23:07:36Z by d778be9d: account 5bd2d411 carried by gitlink 84ce659e28; accept vitest redactions and secret-chip rc 0, 8 passed on 2026-12-08
- [ ] SC15 [lead] Read the AI Gateway log retention for each regional gateway and delete or expire stored payload logs older than the SC9 deploy, recording the gateway ids and the action in the tick evidence; operator-only if the API token lacks the scope (door:operator-only).
  Depends on: SC9.
  Accept: the tick evidence names each of the three gateway ids with the API answer of the delete or expiry call
- [ ] LP-bench [live] Deploy the branch's account Worker, executor and proxy Worker to the eu bench; on a bench org on the Rediacc tier, on a disposable repo made for the run, run a turn that reads a canary secret: the page shows the value behind a "hidden from AI" chip, the reply names only the placeholder, and the gateway log entry for the request carries metadata and no payload.
  Depends on: SC5, SC6, SC7, SC8, SC9.
  Accept: live-proof bench account-smoke
  Needs: bench-deploy
  (corrected 2026-12-28) Opened again. The proof lp-8c45b6dc07ba of 2026-12-09 ran two calls to the account server alone, and not what this step names.

## Risks

- **Over-redaction of short or common values.** The minimum length and the key context bound it; the never-redact corpus is a test.
- **A miss reads as safety.** The page says "known secrets hidden", never "safe"; the canary suite and the second net carry the proof.
- **The model can no longer read a value it needs**, for example to debug a wrong password. That is intended (R20); the user still sees the value, and R21's placeholder covers rotation in sensitive fields.
- **Shared code owes an account vm:check.** Only SC7 changes packages/shared; it rides landing A of the execution guide (CI-NOTES L1).
- **The header name is Cloudflare's, not ours.** SC9 reads it from the docs at build time and its test quotes the sentence, so a renamed header shows up as a doc change, not a silent log.
- **BYO runners and the relay** run the same executor code, so the redactor at the fence covers them without a second implementation (PLAN-sma-byo-relay).
