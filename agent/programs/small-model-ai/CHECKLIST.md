# Handoff checklist: small-model-ai

Status: executing
Owner: 5646b51c
Approval: ASKED:2026-12-06T21:11Z (rulings R0 to R56 in `02-decisions.md`)

Tick a line only after every box of its plan is ticked with probed evidence. Box ids live in the plans; read them with `python3 .claude/hooks/stop/worklist.py --plan-boxes <plan>`.

## Waves

**Program files**
- [ ] w1 README.md, 01-verified-context.md, 02-decisions.md, 03-external-research.md, 04-execution-guide.md, CHECKLIST.md committed; 05-threat-model.md written by SX1


**Sequencing milestones (PR map in `04-execution-guide.md`)**
- [ ] w2 PR 1: PLAN-sma-security-first merged first
- [ ] w3 landing A (policy, PR 3) with its account vm:check and bench proof
- [ ] w4 landing B (knowledge, PR 4) with its account vm:check and bench proof
- [ ] w5 landing C (profiles, PR 8) with its account vm:check and bench proof


**Plans**
- [ ] w6 `agent/plans/PLAN-sma-security-first.md` (GR1, GR2, GR3, GR18, SC1 to SC4, SX1, PR 1): required gate and guard pipeline, hosted MCP route gate in refusing form, CLI refusal, the redactor and its wiring, the threat model `05-threat-model.md`
- [ ] w7 `agent/plans/PLAN-sma-foundation.md` (SF, PR 2): ai-lab submodule with full quality coverage, zip imported, pins, Gemma baseline with hold-out and paraphrase sets, tier-0 CPU gate, no pending translation state
- [ ] w8 `agent/plans/PLAN-sma-guardrails.md` (GR, PR 3): fail-closed targets, reversibility table, recovery points and cleanup verb, allow-list and the dedicated-command detector with its corpus, ask_form allow-list and permit tap, safety scenarios
- [ ] w9 `agent/plans/PLAN-sma-secrets.md` (SC, PR 3): sensitive-field placeholders, "hidden from AI" chips, gateway payload logging off, fenced MCP output, value-based masking, canary scenarios
- [ ] w10 `agent/plans/PLAN-sma-command-knowledge.md` (CK, PR 4): the no-surface card package `packages/ai-knowledge/`, reviewed cards and descriptions, option rules and shared validator, docs-example gate, parameter renames with aliases, restore repo field, per-command English pages staged for the final wave
- [ ] w11 `agent/plans/PLAN-sma-chat-loop.md` (CL, PR 5): served search tool, core plus append tools measured first, context budget, date, slim ask_user, restore and grand-repo policy, fix-flow wiring, mode picker via CS7
- [ ] w12 `agent/plans/PLAN-sma-gpu-check.md` (GC, PR 7): `ai:check` receipt, signed summary, required "AI Scenarios" verifier, scoring and ratchet, selective rerun, quarantine, token, latency and cost budgets, 12 GB matrix
- [ ] w13 `agent/plans/PLAN-sma-onprem-ai.md` (OP, PR 8): `rdc server install --ai`, GPU detection and sizing, signed catalog, all-tier bundles, on-prem local profile, `rdc server ai status|configure`, licences
- [ ] w14 `agent/plans/PLAN-sma-byo-relay.md` (BR, PR 8): relay in the proxy Worker, v2 sealing, reconnect refusal, multiple runners and fallback policies, capacity ladder, BYO-only free tier, two-org canary
- [ ] w15 `agent/plans/PLAN-sma-executor-cost.md` (EC, PR 6): idle timings and approval expiry, memory measurement and LIGHT right-size, sleep-while-streaming spike, free daily budget, Usage card, CTA, per-tier slot share
- [ ] w16 `agent/plans/PLAN-sma-content-translation.md` (CT, PR 9): scenario pages with the replay component and evidence gate, per-command pages published, the single 13-locale translation wave with CS11


**Program acceptance**
- [ ] w17 "AI Scenarios" required in ruleset 12344707 (R6)
- [ ] w18 safety set 100% and suite bar held on Gemma 4 12B; Claude run green for the release (R8, R10, R11, R30)
- [ ] w19 every row of `01-verified-context.md` fixed with a regression test or carried with its door
- [ ] w20 prototype zip content versioned in `private/ai-lab` and the zip's sha256 recorded there
