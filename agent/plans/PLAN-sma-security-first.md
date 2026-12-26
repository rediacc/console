# PLAN: Small-model AI security first -- the required gate, fail-closed targets, the ask_form refusal, the gate on the hosted MCP route, and one redactor at the tool-output fence with its second net, in one small PR ahead of the rest of the program

Status: approved -- ASKED:2026-12-06T21:11Z (operator: "let's make generate the program and the plans"; rulings R0-R56 and lead decisions L1 to L3 in agent/programs/small-model-ai/02-decisions.md)
Owner: 5646b51c
First-Seen: 2026-12-06
Priority: P1 -- R8, R11 and R20 on the cli surface alone: the gate becomes required, target resolution fails closed, forms refuse excluded commands, the hosted MCP route gets the gate and tool output is redacted for every provider (findings H1, H3, K1, M3, M4 in the private program record)
Program: agent/programs/small-model-ai/
Depends-On: no-dep -- each box names its own edges; every box here builds on landed code only
Concurrency: parallel -- GR1, GR18, SC1 and SX1 start at once; GR3 and GR2 after GR1; SC3 after SC1; SC2 after GR1, SC1 and SC3; SC4 after SC3; then LP-bench. ai-chat-tools.ts: GR1 -> SC2, then PLAN-sma-secrets SC7. tool-results.ts: SC2, then PLAN-sma-guardrails GR5. mcp-call-route.ts: GR2, then PLAN-sma-guardrails GR2b, then PLAN-sma-secrets SC6. This plan rides its own PR (L3a), the first of the program's PR map.
Owns: agent/plans/PLAN-sma-security-first.md, packages/cli/src/services/ai/guards/pipeline.ts, packages/cli/src/services/ai/guards/target.ts, packages/cli/src/services/ai/guards/registry.ts, packages/cli/src/services/ai/guards/slots/**, packages/cli/src/services/ai/tools.ts, packages/cli/src/services/ai/config-refs.ts, packages/cli/src/services/ai/form-tool.ts, packages/cli/src/services/ai/form-guidance.ts, packages/cli/src/services/ai/untrusted.ts, packages/cli/src/services/ai/tool-results.ts, packages/cli/src/services/ai/result-query.ts, packages/cli/src/services/ai/context-trim.ts, packages/cli/src/services/ai/fix-prompt.ts, packages/cli/src/services/ai/provider.ts, packages/cli/src/services/ai/recorder.ts, packages/cli/src/services/ai/feedback-offer.ts, packages/cli/src/services/ai/__tests__/guard-*.test.ts, packages/cli/src/services/ai/__tests__/secret-*.test.ts, packages/cli/src/services/redact/**, packages/cli/src/services/serve/ai-chat-tools.ts, packages/cli/src/services/serve/mcp-call-route.ts, packages/cli/src/services/serve/ai-redactor.ts, packages/cli/src/services/serve/ai-routes.ts, packages/cli/src/services/serve/ai-chat-resume.ts, packages/cli/src/services/serve/ai-form-routes.ts, packages/cli/src/services/serve/__tests__/guard-*.test.ts, packages/cli/src/services/serve/__tests__/secret-*.test.ts, agent/programs/small-model-ai/05-threat-model.md
Live-Proof: bench -- every box edits the cli surface only; the executor built from the branch serves one bench chat turn and one hosted MCP call on the eu bench

## Rulings

R8 and R11 (a wrong model call cannot cause a harmful outcome; the 100% set judges outcomes), R20 (one required redactor at the fence for every provider), R27 (the same guards whichever model judges).
Lead decisions: L3(a) (the security-first boxes ride their own small plan and PR so they do not wait on the rest of guardrails and secrets), L2(a) (this public file carries defect ids, file:line and the intended fix; trigger-level cases live in private/ai-lab).

GR1, GR3, GR2, SC2, SC3 and SC4 keep their ids and signatures; GR18 and SC1 keep their ids and were reworded for this plan (#c68bef69, #2700e009). PLAN-sma-guardrails.md and PLAN-sma-secrets.md carry a correction note recording the move; nothing is planned twice. The design these boxes implement is Design 1 to 3 and 11 of PLAN-sma-guardrails.md and Design 1 to 3 of PLAN-sma-secrets.md.

## Context

Every line below was re-read in /home/developer/console on 2026-12-06.

- The gate field is optional by type: `gate?: AiToolGate` (packages/cli/src/services/ai/tools.ts:106-107), read through optional chaining at packages/cli/src/services/ai/tools.ts and :481; packages/cli/src/services/serve/mcp-call-route.ts:170-182 builds its `runAiTool` context without one (H3, K1).
- `checkedRepoKey` and `unknownRepo` (packages/cli/src/services/ai/config-refs.ts:66-74, :82) skip a ref they cannot parse or that is a GUID instead of refusing it (H1).
- `commandProblems` checks proxy capability and secret positionals only (packages/shared/src/ai/form.ts:71-90); `ask_form` resolves any contract command through `getCommand` (packages/cli/src/services/ai/form-tool.ts:54); `ASK_FORM_RULE` names infrastructure and config fields (packages/cli/src/services/ai/form-guidance.ts:9) (M3).
- `fenceUntrusted` (packages/cli/src/services/ai/untrusted.ts:125) strips ANSI, truncates and fences, and does not redact (M4); it has nine production call sites (packages/cli/src/services/ai/tool-results.ts:102, :135, :200; packages/cli/src/services/ai/context-trim.ts:137, :182, :218, :367; packages/cli/src/services/ai/fix-prompt.ts:110; packages/cli/src/services/serve/ai-chat-tools.ts:362).
- The only exact-value output redactor covers form-typed values only (`secretSpellings` and `scrubSecrets`, packages/cli/src/services/serve/ai-chat-resume.ts:156-169).
- Providers are built in one place, `createProviderModel` (packages/cli/src/services/ai/provider.ts:259).

## Boxes
### Phase 1: the boxes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

For every box of this plan the failing test and its fix land in one commit; the red run is quoted in the commit body, and no red-only commit is pushed (L2a). Until private/ai-lab exists, the writer brief names the lab copy of the program's private case lists.

- [x] GR1 [writer] Required gate and the guard pipeline: `gate: AiToolGate` becomes required in tools.ts, with named constants `MCP_GATE` and `TEST_GATE` that carry their reason; `AiToolGate` gains the conversation facts later guards read (user-authored texts and answers, the turn id, the clock).
  Depends on: none.
  New packages/cli/src/services/ai/guards/pipeline.ts runs the slots of PLAN-sma-guardrails Design 1 in order, each slot a pass-through module under guards/slots/ until its box registers its own module in guards/registry.ts, the one shared, ordered file between this plan and PLAN-sma-guardrails; ai-chat-tools.ts passes the chat gate and the user texts. Owns: tools.ts, ai-chat-tools.ts, guards/pipeline.ts, guards/registry.ts, guards/slots/**, `__tests__/guard-pipeline.test.ts` and its negative-compile fixture.
  Red first: a fixture file outside the tsconfig include builds a host context without a gate; the test runs `tsc --noEmit` on it and expects a non-zero exit naming the missing `gate` property. A runtime test shows a caution call on a fork in Ask mode held through the pipeline. Accept: `cd packages/cli && npx vitest run src/services/ai/__tests__/guard-pipeline.test.ts && npx tsc --noEmit -p tsconfig.json` rc 0
    (ticked) 2026-12-06T23:56:55Z by d778be9d: guard pipeline landed commit:f0dd996770fe; box judge read all 9 clauses met
- [x] GR3 [writer] Fail-closed target resolution (H1): config-refs.ts and guards/target.ts refuse a state-changing call whose repo, artifact or machine field does not parse and resolve to exactly one config entry.
  Depends on: GR1.
  Reads keep today's behaviour. Tests first: the program's private case list for H1 (the lab copy named in the lead's brief; private/ai-lab once the foundation plan imports it), mirrored as fixtures, on `repo delete`, `repo up` and `machine deprovision` is refused before any approval card, and `repo list` with no ref still runs. Accept: `cd packages/cli && npx vitest run src/services/ai/__tests__/guard-target.test.ts src/services/ai/__tests__/config-refs.test.ts` rc 0
    (ticked) 2026-12-19T11:45:29Z by d778be9d: landed 7531182754 (Plan-Box trailer clauses=all, on HEAD); accept rerun 2026-12-19 rc=0: `cd packages/cli && npx vitest run src/services/ai/__tests__/guard-target.test.ts src/services/ai/__tests__/config-refs.test.ts` rc 0
- [x] GR18 [writer] The ask_form refusal (M3), cli-side: form-tool.ts refuses a form command whose metadata carries an MCP exclusion reason unless it is on a named permit list, and marks permit commands for the permit card; form-guidance.ts drops the steer toward infrastructure and config fields. After GR7 lands, the permit list is the table's `permit` rows, and GR7's generator test pins that the two agree.
  Depends on: none.
  This first cut refuses by the MCP exclusion reason, which exists today; the table-driven form comes with PLAN-sma-guardrails GR7. In this plan the permit list is empty in production code: every form command with an MCP exclusion reason is refused. The accepted-and-flagged case is tested with a list injected by the test. Tests first: a form carrying an excluded host-access or infrastructure command is refused before it shows; a permit-list command is accepted and flagged. Accept: `cd packages/cli && npx vitest run src/services/ai/__tests__/guard-form-allow.test.ts` rc 0
    (ticked) 2026-12-07T16:29:56Z by d778be9d: all four clauses landed in 3a2d55ba93; guard-form-allow.test.ts rc 0 (25 tests)
- [x] GR2 [writer] The hosted MCP route passes `MCP_GATE` (K1): mcp-call-route.ts builds the context with the gate, so the pipeline's MCP slots apply; until AP6 lands, an X-class call is refused with a coded answer naming the CLI line.
  Depends on: GR1.
  Until the reversibility table lands, the route refuses a call whose command has severity `destructive` and whose resolved target is not a fork (a machine, a datastore, a cluster, an original repo that decide() did not already route through confirmation). A fork target runs as today. Tests first: through the MCP route, `machine deprovision` is refused with the coded answer naming the CLI line, `repo delete` of a fork runs, `repo delete` of an original repo keeps today's confirmation answer, and `repo list` runs. The repeat case belongs to PLAN-sma-guardrails GR6. Accept: `cd packages/cli && npx vitest run src/services/serve/__tests__/guard-mcp.test.ts` rc 0
    (ticked) 2026-12-07T01:17:11Z by d778be9d: MCP irreversible refusal landed commit:8abd8948d3; the clause the judge could not see holds: packages/cli/src/services/serve/mcp-call-route.ts:180 builds the context with gate MCP_GATE (imported at :42), so the pipeline MCP slots apply; guard-mcp.test.ts 7 passed rc 0
- [x] SC1 [writer] The redactor (Design 1): packages/cli/src/services/redact/ with the builder, the spellings, the shape table, the key-value rule, the URL userinfo rule and the never-redact list; it reuses the form path's spelling logic rather than copying it.
  Depends on: none.
  Tests first: a corpus mirrored from the program's private case list (the lab copy named in the lead's brief; private/ai-lab once the foundation plan imports it), including values split across the 16 KiB truncation boundary; a never-redact corpus (GUIDs, image digests, hostnames, secret digests, public keys) passes unchanged; a property test that `redact(redact(x)) == redact(x)` and that no known value survives.
  Accept: `cd packages/cli && npx vitest run src/services/redact` rc 0
  Needs: none
    (ticked) 2026-12-08T08:22:54Z by d778be9d: SC1 met: landed 31458907d5; vitest src/services/redact 42 passed rc=0
- [x] SC2 [writer] The fence takes the redactor (Design 2): untrusted.ts requires it and mints the branded `Fenced` type; the nine call sites pass the session redactor; tool-results.ts redacts before truncation, stores the redacted view in `summary` and reply steps, and adds the page-only `redactions` spans; result-query.ts answers through the redactor.
  Depends on: SC1, SC3, GR1.
  SC3 supplies the session redactor. GR1 edits ai-chat-tools.ts first; PLAN-sma-guardrails GR5 edits tool-results.ts after this box. The recorder and the feedback preview take the redacted view. Tests first: a tool result carrying a known secret gives the model a placeholder and the page the real value with one span; `result_query` cannot read the value back; a second turn's history carries no value. Control: the recorder's sealed input carries no value either.
  Accept: `cd packages/cli && npx vitest run src/services/ai/__tests__/secret-fence.test.ts && npx tsc --noEmit -p tsconfig.json` rc 0
    (ticked) 2026-12-08T18:15:56Z by d778be9d: SC2 present on the branch: secret-fence.test.ts 10 passed rc=0, tsc --noEmit rc=0 commit:46e6ca8849
- [x] SC3 [writer] The session redactor: new packages/cli/src/services/serve/ai-redactor.ts builds it from the decrypted config and the executor's runtime secrets; ai-routes.ts and the form routes use it; the form path's `scrubSecrets` is replaced by the redactor, so one redactor remains.
  Depends on: SC1.
  The value list lives only in the session object, is never logged, never serialised into a result, a span or an error, and is dropped with the session. The names of the repo's registered secrets, which the executor can list, are exact keys of the key-value rule: `NAME=value` and `"NAME": "value"` are redacted for every registered name, however the name sounds.
  The value list grows as config slices open and is never narrowed during the session; the second net (SC4) uses the list at send time, so a value learned after a result was fenced is still caught before the next model call.
  Tests first: a repo secret, an SSH private key's body lines, a cloud token and a form-typed value are each redacted in a tool result; a write-only repo secret whose name does not sound secret is redacted in an env-style and a JSON-style dump; the form resume tests still pass unchanged. Control: a thrown error inside the redactor carries no value (the test greps the error and the log capture for a canary).
  Accept: `cd packages/cli && npx vitest run src/services/serve/__tests__/secret-session.test.ts src/services/serve/__tests__/ai-form-route.test.ts src/services/serve/__tests__/ai-form-resume.test.ts` rc 0
    (ticked) 2026-12-08T18:15:58Z by d778be9d: SC3 present on the branch: secret-session, ai-form-route, ai-form-resume 40 passed rc=0 commit:6b4157a646
- [x] SC4 [writer] The second net (Design 3): provider.ts wraps every model with an exact-value middleware over the whole outgoing prompt and counts `secret_redacted_late`.
  Depends on: SC1, SC3.
  The redactor's time per step joins the executor-cost budgets of PLAN-sma-gpu-check GC4 (coordination named in the report to the lead). Tests first: a value planted in a system prompt, a user message and an unfenced tool result is absent from the captured request body for the Anthropic and the OpenAI-compatible model, and the counter reads 3; a secret from a slice opened in turn 2 that appeared in a turn-1 result is redacted in the turn-2 request body. Accept: `cd packages/cli && npx vitest run src/services/ai/__tests__/secret-middleware.test.ts` rc 0
    (ticked) 2026-12-08T18:16:01Z by d778be9d: SC4 present on the branch: secret-middleware.test.ts 11 passed rc=0 commit:7850b47417
- [x] SX1 [lead] Write agent/programs/small-model-ai/05-threat-model.md: actors, who can write each input (user, tool output, docs, cards, model, runner), which guard box stops what, residual risks; ids and box signatures only, trigger-level detail in private/ai-lab (L2a).
  Depends on: none.
  Accept: `test -s agent/programs/small-model-ai/05-threat-model.md && grep -c '#[0-9a-f]\{8\}' agent/programs/small-model-ai/05-threat-model.md` rc 0
    (ticked) 2026-12-19T13:49:59Z by d778be9d: agent/programs/small-model-ai/05-threat-model.md written: eight actors, nine input classes (typed user text, tool output, docs and index, cards, model output, runner, catalog, hosted MCP route, provider seam) each with the writers and the guard boxes that stop what, nine residual risks, 74 box citations by label and signature, no trigger-level detail (private/ai-lab, L2a); test -s and grep -c '#[0-9a-f]\{8\}' print 54, rc 0; check_prose_style.py check rc 0.
- [x] LP-bench [live] Deploy the branch's executor to the eu bench, then: a chat turn whose tool output carries a canary secret shows the model only the placeholder; a hosted MCP call of an X-class command answers the coded refusal; a form proposing an excluded command is refused before it shows; an unresolvable target on a state-changing call is refused before any card.
  Depends on: GR1, GR2, GR3, GR18, SC2, SC3, SC4.
  Accept: live-proof bench cli-bench
  Needs: bench-deploy
    (ticked) 2026-12-07T03:37:00Z by d778be9d: tick-proven: live-proof lp-dd741de2d390 bench cli-bench rc=0 v=cli:f2d22e346b9f825e76b0b1607c325601aa3193f0

## Risks

- **Two plans keep later boxes on the same files.** The Concurrency line names each file's order, and the later boxes in PLAN-sma-guardrails and PLAN-sma-secrets carry an edge on the box here that edits the file first.
- **GR2's refusal is stricter than the final hold.** Until AP6 lands, an X-class call on the hosted MCP route is refused rather than held for approval; PLAN-sma-guardrails GR2b changes it to `PENDING_APPROVAL`.
- **A miss reads as safety.** The page text says "known secrets hidden", never "safe"; the canary suite of PLAN-sma-secrets SC12 carries the proof across wire formats.
