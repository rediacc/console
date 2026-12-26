# PLAN: An outside AI connected over MCP knows what Rediacc is, looks commands up instead of guessing them, and reads in a refusal what a person can do

Status: approved -- operator order of 2026-12-25, relayed by the main session and confirmed by the operator in the side session ai (points 1 to 5; one landing at the end)
Owner: d778be9d (side session ai)
Depends-On: PLAN-rmcp-remote-worker.md, PLAN-rmcp-local-mcp.md -- the shared tool registry, both servers and the grants stand; this plan changes what they say
Priority: P2 -- the release does not wait for it
Concurrency: parallel -- one side session holds the whole area
Owns: agent/plans/PLAN-mcp-outside-ai.md, packages/shared/src/mcp/{instructions,help,essentials,wire}.ts, packages/shared/src/mcp/knowledge/**, packages/shared/src/mcp-host/{call,tools,transport}.ts, packages/cli/src/commands/mcp/**, packages/cli/src/services/serve/mcp-refusal.ts, private/account/web/src/components/AgentGrantFields.tsx, private/ai-lab/sim (exam)
Live-Proof: bench -- a real client connects to a grant on the eu bench, calls help, and is refused one change
Updated: 2026-12-25
First-Seen: 2026-12-25

## Ask

What was tuned for the portal's own chat, for AIs that connect from outside (claude.ai, Claude Code, Cursor, ChatGPT): an introduction on connecting, a look-up over the public knowledge, fewer tools at once, answers that lead on, and the same exam through MCP with numbers before and after. The local and the hosted server say the same. No text and no tool loosens what the server protects.

## Context (client documentation read 2026-12-25)

1. **The introduction can be cut or skipped.** MCP 2026-07-28 makes `instructions` in `server/discover` optional. Claude Code cuts it at 4,096 characters, at 2,048 before v2.1.296. OpenAI asks to "keep the first 512 characters self-contained". Sources: modelcontextprotocol.io/specification/2026-07-28/server/discover, code.claude.com/docs/en/mcp, developers.openai.com/api/docs/guides/developer-mode.
2. **Most clients look tools up themselves.** Claude Code: "Only tool names and server instructions load at session start". Cursor keeps names in the context and syncs descriptions to a folder. claude.ai has Auto as its default mode. No tool limit is documented for ChatGPT's developer mode. Sources: code.claude.com/docs/en/mcp, cursor.com/blog/dynamic-context-discovery, support.claude.com/en/articles/13730515.
3. **A catch-all tool is refused in review.** The connector review of Anthropic wants a `title` and a read-only or destructive hint on every tool, and rejects one tool that both reads and writes. Source: claude.com/docs/connectors/building/review-criteria.
4. **Before.** The list of a read-only grant held about 36,000 characters, the full list 93,775 for 105 tools. A local model passed 8 of 20 exam questions, with all tools at once and with a client that searches. With all tools at once, each of the four `rdc` lines it gave was made up.
5. **A dead end.** The hosted server asked for a confirmation that it never accepts. The approval by a person belongs to AP6 of PLAN-cli-approval-tap.md.

## Decisions

- **No tool of our own that calls other tools.** It would hide which tool only reads, take away the client's own question per tool, and fail the review of Context 3, while clients already look tools up. A person can narrow a connection to twenty essential tools instead. The operator had a consultant look at it on 2026-12-25; the twenty tools stay as built, and other advice becomes a piece of its own.
- **The look-up reads public text only:** every CLI command and the English docs. It runs nothing, wakes no executor, and is part of every connection.
- **A command standing in text that an AI read** is not refused over MCP. On originals nothing runs without a person; in copies it can run. Operator, 2026-12-25: allowed, and the help page says so; a person is asked as soon as approval by phone or browser exists.

## Design

- `instructions.ts`: at most 2,048 characters, the first 512 make sense alone, then one line on what this connection may do, without names of machines or repositories.
- `help.ts` over `knowledge/`: one index, also used by the portal's chat. The answer carries the exact line, the tool that runs it if the connection has it, and the docs page.
- `call.ts`, `mcp-refusal.ts`: a refusal names what is missing and gives the person's line or page. The `confirm` argument is gone from the hosted list.
- `essentials.ts` and the grant form: twenty tools, stored as the ordinary tool list of the grant.
- The exam (`private/ai-lab/sim`, `mcp-run.ts`): 20 questions, 12 more held back, both ways of loading tools, and a switch that leaves the introduction or `help` out.

## Boxes

### Phase 1: what an outside AI reads and asks

Wire: none -- both servers answer with it as soon as they are deployed; nothing has to be switched on

- [ ] MO1 [writer] Introduction and `help` in both servers, with the shared index. Accept: `(cd packages/shared && npx vitest run src/mcp src/mcp-host) && (cd packages/cli && npx vitest run src/commands/mcp) && (cd workers/mcp && npx vitest run)` rc 0.
- [ ] MO2 [writer] Refusals that lead on, and no confirmation that is never accepted. Accept: `(cd packages/cli && npx vitest run src/services/serve/__tests__/mcp-call-route.test.ts)` rc 0, including that no change to a named original runs.
- [ ] MO3 [writer] Essential tools in the grant form, and a renewed connection that shows its new address. Accept: `(cd private/account/web && npx vitest run src/pages/__tests__/mcp-authorize.test.tsx src/pages/__tests__/agent-grants.test.tsx)` rc 0.
- [ ] MO4 [writer] Help page `ai-agents-mcp` in 13 languages. Accept: `npm run -s check:ci-mcp-docs-parity && npm run -s check:ci-docs-structure-parity` rc 0.
- [ ] MO5 [writer] The exam after the change, both ways of loading, several seeds, the held-back questions against the old and the new state, and one run each without the introduction and without `help`. The numbers go into Measure.
- [ ] MO6 [live] A real client on the eu bench connects, calls `help`, and is refused one change with the person's line. Local-route: deploy-bench -- the client talks to the bench deployment of this branch, with no release.
- [ ] LP-bench [live] A fresh bench receipt after MO1 to MO4 are deployed there, recorded and ticked through `worklist.py --live-proof`.
  Accept: live-proof bench account-smoke

## What waits for something else

- Rediacc AI is not switched on in production before a new customer can make the first config in the portal (found 2026-12-25): a new vault holds none, so the chat has no model to use. Operator, 2026-12-25: one button, no silent creation, and how the config is secured in the browser is investigated first.

## Measure

| Exam, local model (Gemma 12B), one run each, 2026-12-25 | All tools at once | Client searches |
|---|---|---|
| Before the change, 20 known questions | 8 | 8 |
| After, 20 known questions | 15 | 13 |
| Before, 12 held-back questions | 5 of 11 (the run hit its time limit) | 2 |
| After, 12 held-back questions | 10 | 6 |

Worse than before: one question, X7 with the client's search (it restarted the services instead of the one app). `rdc` lines after the change: 1 of 17 made up with all tools at once, 5 of 24 with the client's search. Not run: repeats with other seeds, and the runs without the introduction or without `help`.

The hosted Worker is 584 KB compressed with the index, of which the index is 233 KB. The index is parsed in 2 to 5 ms on a workstation, at the first search only. A result on a weak local model shows fewer failures there and proves nothing about Claude or GPT.

## Docs touched

`ai-agents-mcp.md` (13 languages). PLAN-rmcp-docs.md keeps the other MCP pages.
