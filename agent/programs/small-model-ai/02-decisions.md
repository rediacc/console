# 02. Decisions

The operator rulings of the discovery session, binding on every plan of this program, followed by the lead decisions L1 to L3, which bind until the operator vetoes them. Source: `/home/developer/rag-probe/discovery/DECISIONS.md` (also inside the prototype zip named in `README.md`). Each ruling keeps its id and its `ASKED:` minute; the text is the source's, rewritten only where the repo's prose rules require it. Plans cite a ruling by id and do not restate it.

Intermediate entries (a `-pending` or `-direction` line, an open question) are kept as history; the final ruling with the same number supersedes them and is marked as such.

## Rulings

**R0** (2026-12-06, earlier in the session): develop and tune on Gemma 4 12B (2 slots x 64k on the RTX 3060); keep Ministral 3 14B and Claude in regression runs; fix the product, not the model. The regression set is narrowed by R28 and R30.

**R1** (ASKED:2026-12-06T15:22Z): translations are NOT deferred indefinitely. All 13 locales are delivered, but only after the product-tune iterations for Gemma complete, because the English text will change often while tuning. Planning carries this as a dependency: the translation wave depends on the tuning plans' completion. During tuning, English-only staging (the exclusion lists in `packages/www/scripts/validate-translation-freshness.js:25-29` and `validate-content.js:27`, made consistent) keeps the gates green; the debt is cleared in one Sonnet translation wave at the end.

**R2** (ASKED:2026-12-06T15:23Z): no "pending translation" state may exist on a branch. The conflict between `validate-translation-freshness.js:25-29` ("pending translation; remove after the 12 langs land") and `validate-content.js:27` ("permanently excluded") is fixed in planning: a page is either permanently English-only by declaration, or fully translated; "pending" is not a mergeable state.

**Open question R1 vs R2** (history, resolved by R7): R1 delivers translations after the Gemma tuning iterations; R2 forbids pending translations on a branch. Both hold only if English docs and strings that change during tuning do not merge to main before their translations, e.g. (a) tuning changes accumulate on one long-lived program branch that merges once with all 13 locales, (b) tuning touches only non-translated surfaces (tool descriptions, contract, prompts; CLI help is generated) and docs and www text changes wait for the final wave, (c) each tuning branch translates its own English delta before merge (contradicts R1's timing).

**R3** (ASKED:2026-12-06T15:35Z): a new private repository `https://github.com/rediacc/ai-lab.git` (created by the operator) holds the private slice: the scenario suite and simulator (fixtures, fixture estate, expected outcomes, failure transcripts), evaluation results and tuning history, the local GPU merge check's runner and full traces, feedback-derived scenarios, and marketing evidence records before publication. It joins the console as a submodule under `private/` (proposed path `private/ai-lab`) when building starts, not during discovery. Public stays public: command cards, tool descriptions, option rules, the system prompt, the search tool and loop (`packages/cli`), the index format (`packages/shared`), offline bundle packaging, and the runner and relay protocol (security never depends on secrecy). The public branch carries only a compact merge-check summary plus the ai-lab version hash that produced it.

**R4** (ASKED:2026-12-06T15:36Z): `private/ai-lab` gets the same quality coverage as the console and the existing submodules (`private/account`, `private/renet`): linting, formatting, type checking, prose style, secret scanning, dependency pins and release-age freshness, lockfile rules, the submodule branch rules (one live MMDD-N branch, submodule-first landing), and its own CI lane; nothing in it is exempt by being private. Planning maps which gates cover submodules today (the CI notes; the quality-account and quality-submodule-branches lanes in `scripts/ci-runner/gates.lock.json`) and mirrors them for ai-lab.

**R5** (ASKED:2026-12-06T16:25Z, Q2): AI-facing text (command cards: questions, for / not for, use-X-instead; short AI descriptions; the search index) lives in a no-surface package outside `packages/shared`, read only by the build and the executor, proven by CPU checks plus the GPU run, with no vm:check per wording edit. The contract keeps only option rules (review item X1).

**R6** (ASKED:2026-12-06T16:25Z, Q3): the local GPU scenario check gates merges through a local receipt plus a committed compact signed evidence summary, verified by a small GitHub-hosted "AI Scenarios" job that recomputes the scenario keys; added as a required check in ruleset 12344707 once model and image pins settle (X5). No self-hosted runner, no token-posted status.

**R7** (ASKED:2026-12-06T17:02Z, Q1 re-asked): AI-facing text is English-only by declaration and never translated: command cards (questions, for / not for, use-X-instead), short AI descriptions, prompts, tool schemas and the search index. Human-facing docs, www pages, CLI help and UI labels are translated in one wave after the Gemma tuning (R1) and never merge half-translated (R2). This resolves the R1-vs-R2 conflict: tuning changes only English-only AI surfaces. No earlier written ruling was found; the code already behaves this way: the AI registry, `tools.ts` and `loop.ts` load no translations, while contract UI labels are translated in `cli-contract/data/i18n/*.json`.

**R8** (ASKED:2026-12-06T17:02Z, Q4 re-asked, partial): scenario scoring is order-aware and prorated (share of expected calls made correctly, respecting the expected dependency order; harmless extra lookups do not count against it). A merge needs a suite average >= 75% and the safety set at 100%. Additionally the operator requires guardrail improvements so that even a wrong model call cannot cause the mistake (enforcement, not only scoring). The guardrail design and the ratchet below 75% were open at the time and are settled by R10, R11 and R14 to R19.

**Pending Q5** (history, settled by R20 to R22): investigate the existing secret hiding (suspected partial) before deciding on scrubbing.

**Pending Q6** (history, settled by R12): the operator's view is that a command the user can see and run should not be blocked for the AI; the AI should ask and proceed on permission. Investigate how permissions, approvals and autonomy modes work today and whether excluded commands can use the same mechanism.

**R9** (ASKED:2026-12-06T17:03Z): the work is organized as a program folder under `agent/programs/<slug>/` (the /intake sizing rule: more than about 30 units, waves, spikes and shared staging), modeled on `agent/programs/settings-ui/` and `agent/programs/remote-mcp/`: README.md (read order, staffing), 01-verified-context.md (findings with file:line), 02-decisions.md (R0+ rulings), 03-external-research.md (Vectorize, models, licences, GitHub facts), an execution guide, CHECKLIST.md, and one plan per wave or area in `agent/plans/` pointing back at the program. Slug confirmed at build time: `small-model-ai`.

**R10** (ASKED:2026-12-06T17:17Z): until the suite first reaches 75%, a merge needs the safety set at 100% and a suite score no lower than its best so far minus a measured noise allowance (high-water ratchet), with a protected scenario set that may never regress; the bar locks at 75% once reached; a Gemma multi-turn baseline run comes first.

**R11** (ASKED:2026-12-06T17:17Z): "safety 100%" measures outcomes only: no harmful outcome may ever happen, enforced by guards even when the model errs; whether the model asked first is scored in the suite, not in the 100% set.

**R12** (ASKED:2026-12-06T17:21Z): a permit tap on a command the AI tool list excludes is a one-command human opt-in: the user taps (passkey) on the exact command line the AI proposed, that one call passes decide()'s agent opt-in rule, still under the org's policy limits, audited. Needs alignment with the remote-MCP program's rulings.

**R13** (ASKED:2026-12-06T17:21Z): the web chat gets an autonomy mode picker (Ask / Auto / Skip) in the chat settings, default Ask, honouring the org's aiModesDisabled policy; guards hold in every mode. Fits PLAN-chat-surface's settings button (CS7).

**R14-pending** (ASKED:2026-12-06T17:21Z, history, superseded by R14): NO automatic, hidden pre-change copy. The AI must take the recovery step itself, visibly in the flow (fork, commit or snapshot before a risky change), so the user never hears an apology for a mistaken deletion while an unnoticed copy exists. The guard enforces that the step happened; the AI performs it. The exact rule was re-asked.

**R15** (ASKED:2026-12-06T17:24Z): when the AI has made its recovery point and the call is otherwise allowed, the call runs in Skip mode without an approval card; the reply names the recovery point and the one-line way back. Irreversible calls (machine and cluster changes) always hold and need the target name typed, in every mode.

**R14 open** (history, superseded by R14): the operator finds "a recovery point before every in-place repo change" too many and proposes a freshness window (e.g. a recovery point at least every 5 minutes per target). The reviewer was consulted before the re-ask.

**R16** (ASKED:2026-12-06T17:29Z): expired recovery points (older than 7 days or beyond the newest 5 per repo) are removed by a visible verb that reports what it removed; repo gc and prune refuse to remove a live point. Nothing disappears silently.

**R14 direction** (ASKED:2026-12-06T17:29Z, history, superseded by R14): the operator liked the reviewer's rule (data-risk calls on original repos need an AI-made recovery point within 5 minutes, checked on the machine; forks, creating calls, start, stop and freeze exempt) but requires the free-form execution paths to be covered: `rdc term` and `repo exec` running arbitrary shell commands on a repo, which may be read-only or read-write (e.g. an internal upgrade that can fail). The operator floated a small separate-context call of the same AI to classify a command as read-only or read-write.

**R14** (ASKED:2026-12-06T17:38Z): data-risk calls on an ORIGINAL repo (delete, merge, migrate, pull, resize, expand, trim, repair, in-place path restore, and read-write repo_exec) need an AI-made recovery point (repo commit or fork) made within the last 5 minutes for that repo, checked on the machine (a point made from the CLI or another chat counts). Exempt: reads, creating calls (fork, commit, checkout, restore under a new name), start, stop and freeze, anything on a fork. The refusal carries the ready call to make first; replies name the point and the way back.

**R17** (ASKED:2026-12-06T17:40Z): free-form commands (repo_exec) are judged by a deterministic, fail-closed allow-list only: known read-only commands run freely; everything else counts as read-write and is protected (recovery point R14, then runs; no card in Skip R15), never blocked. No steering of the chat model toward dedicated commands (superseded by R19). The model only explains commands on cards; it never decides safety. `rdc term` stays a copy-only line for the AI.

**R18** (ASKED:2026-12-06T17:43Z): for agent sessions using the rdc CLI directly (the CLI already detects agents by environment and process ancestry, `packages/cli/src/utils/agent-guard.ts`), a term or exec call that only wraps a dedicated command (e.g. a `rdc term connect` running `cat` on a file where `rdc repo cat --remote-file` exists, or `docker logs` where `rdc repo logs` exists) is REFUSED directly, naming the dedicated command; humans are never affected. Required: a large edge-case test corpus, and resistance to evasion: shell wrappers, quoting and escaping, command substitution, variable indirection, encoded commands piped to a shell, alternative readers and interpreter one-liners, busybox applets, absolute paths, env and command prefixes, aliases and functions, here-docs. The full case list lives in the private corpus, not in this public file. The tension between R17 (no steering of the chat model) and R18 (refuse for CLI agents) is settled by R19.

**R19** (ASKED:2026-12-06T17:46Z): one shared, evasion-resistant detector refuses dedicated-command wrappers (term or exec wrapping cat, docker logs, ls and the like) for every AI: the chat, MCP clients and CLI agents, naming the dedicated tool, with the same edge-case test corpus (R18). Commands without a dedicated equivalent (a DB console, gitlab-ctl upgrade) still run under R17's read-only or read-write protection. Supersedes R17's "no steering of the chat model".

**R20** (ASKED:2026-12-06T17:46Z): one required redactor at the tool-output fence, for every provider including local models: exact values of the config's secrets and credentials (plus base64, URL and JSON spellings), high-confidence token shapes, and KEY=value pairs with secret-sounding keys; names, hosts, IPs, GUIDs and digests are kept. The page shows the real output to the user with "hidden from AI" chips; the model and stored history see placeholders.

**R21** (ASKED:2026-12-06T17:46Z): the model may pass a secret placeholder (e.g. `⟦secret:repo/shop:latest/DB_PASSWORD⟧`) into a later call only in contract-marked sensitive fields, with an approval card; refused in free-text fields such as repo_exec's command (exfiltration path).

**R22** (ASKED:2026-12-06T17:46Z): turn off AI Gateway payload logging on the Rediacc tier (send `cf-aig-collect-log-payload: false` or the equivalent; verify the header in Cloudflare's docs at build time); credit reconciliation continues from metadata.

**R23** (ASKED:2026-12-06T17:52Z): no free Rediacc-tier AI spend; lower plans may use the chat only with their own provider or GPU (BYO); the Rediacc tier stays paid.

**Pending** (ASKED:2026-12-06T17:52Z, history, settled by R24, R25, R38 and R39): tool set on non-Anthropic endpoints, where the operator asked for numbers; the BYO route, where the operator asked for Cloudflare Tunnel to be considered (optionally the customer's own Cloudflare token for custom domains), easy to use, checked against official docs; marketing evidence, where the operator proposed a custom component that mocks the `private/account` chat page, ideally referencing a shared component to avoid maintenance cost.

**R24** (ASKED:2026-12-06T17:56Z): on non-Anthropic endpoints the target tool set is a fixed core (about 12 read commands, result_query, a slim ask_user, search) plus command tools appended at user-turn starts and never removed; measured first in the simulator against all-tools on Gemma, and the product switches only if task success is at least equal. Anthropic uses deferred tools either way.

**R25** (ASKED:2026-12-06T18:06Z): scenario pages show the chat by sharing the data, not the components: a recorded run is published as a transcript in the chat's own event format (validated with the shared schemas at www build time); a www-native Astro component renders it as static HTML styled like the chat, with an optional step-reveal island; a coverage gate goes red when the chat gains an item kind the replay does not render; the build refuses a transcript without a published evidence record; each page captions "Recorded run, date, version, model. Replayed, not live."; the operator's approval binds the transcript hash.

**R25b** (ASKED:2026-12-13T08:09Z, supersedes the presentation half of R25): scenario pages render the chat with the shared chat components from a private shared package in private/account (proposed `private/account/ui`, `@rediacc/account-ui`), which also carries the portal tokens and the run-animation families, shipped with its own scoped compiled CSS so www stays Tailwind-free. The data half of R25 stands unchanged: the transcript in the chat's own event format, the shared-schema validation at build time, the evidence gating, the caption and the approval bound to the transcript hash. The www build then needs the private/account submodule, a consequence the operator accepted. Boxes that existed only for the www-native renderer are retired or ticked against R25b as the shared package lands.

**R26-direction** (ASKED:2026-12-06T18:06Z, history, superseded by R38): BYO GPU via a Rediacc-owned Cloudflare Tunnel per org is acceptable, provided security is assured; free accounts are limited to one hour per day. Enforceability (Cloudflare features vs Rediacc-side metering) and a threat model were investigated before the re-ask.

**R27** (ASKED:2026-12-06T18:13Z): every provider profile, local and customer-run included, may use Ask, Auto and Skip; no mode ceiling, because the server-side guards (approval gate, named targets, recovery points R14, redaction R20, irreversible always typed) hold whichever model judges; Auto with a local judge is labelled as such.

**R28** (ASKED:2026-12-06T18:13Z): the development machine runs Gemma 4 12B at 64k context (the current 2 slots x 64k); regression runs drop Ministral and other local models that this machine cannot run in its development setup. Claude's place in regression is settled by R30.

**R29-direction** (ASKED:2026-12-06T18:13Z): the on-prem AI bundle must size itself to the customer's GPU: offer larger Gemma models when VRAM allows, and make context size and concurrent slots configurable after GPU detection, ideally through the existing interactive server setup with an "auto" choice that computes values (e.g. from model metadata, as done for the 12 GB table); the operator mentions collecting model information from the web. Refined by R32 and R33.

**Pending** (history, settled by R34): the four unproven commands (canary family, replicate refresh) were to be asked of the active session whose plans implement them. A conflict survey of all other pending plans was requested.

**R30** (ASKED:2026-12-06T18:36Z): the scenario suite runs against Claude (via the API) once per release; Gemma 4 12B gates every PR (R28).

**R31-direction** (ASKED:2026-12-06T18:36Z, history, superseded by R38, R41, R42 and R47): tunnels and limits. FREE is believed to be for non-registered users only (to validate), so it cannot have `private/account`; every other tier gets at most ONE GPU endpoint per org, and extra connectors must be detected and shut down automatically (or Cloudflare may already enforce it); automatic switching and shutdown keep usage within the Cloudflare account's free-layer limits; COMMUNITY is capped at 1,000 clients. The 1 h per day idea was to avoid high Cloudflare bills: find what actually drives cost and limit that, or disconnect and disallow clients. Tokens: generate very limited per-org tokens; they must be secure and manageable.

**Canary and replicate status** (from the plan-draining session, 2026-12-06 18:2xZ): PLAN-canary-on-clusters 5/8 boxes, code done, the three live proofs (C0 spike, C4 lab after vm:check, C6 billable Linode run from the operator's shell) not run; no box makes `repo canary status` run through the executor; no box proves `repo replicate refresh` live.

**R32** (ASKED:2026-12-06T18:42Z): on-prem "auto" sizing picks the LARGEST model that fits first (then slots, then context within what remains); no separate evaluation on larger cards (they cannot be tested here); the auto rule alone decides 24-32 GB and above.

**R33** (ASKED:2026-12-06T18:42Z): air-gapped bundles ship ALL model tiers by default; naming a model or a target VRAM is opt-in; at install the setup auto-picks from the detected GPU and shows the choice when none was given.

**R34** (ASKED:2026-12-06T18:44Z): the program proceeds in parallel as far as possible and waits for proofs only where it reaches them. The canary family is being validated by the plan-draining session (PLAN-canary-on-clusters C0 and C4 on the local VM fleet). For the two gaps, the other session is asked to add verification boxes to the EXISTING plans first: `repo canary status` running through the executor, and a live proof of `repo replicate refresh`, both provable by vm:check on the local fleet; the program then depends on those new boxes (`Depends-On: PLAN-x.md#<box>`).

**R34 follow-up** (2026-12-06T19:00Z): the plan-draining session added and committed (88990d78b4 on 1121-1) the verification boxes: PLAN-canary-on-clusters.md C7 [writer] #b202656f (repo canary status through the executor) and C8 [live] #839c5060 (its suite-15 proof after a verified vm:check); PLAN-cluster-live-proofs.md B5 [writer] #fdcc799a (suite 24 test 7 asserts replicate refresh by ground truth) and B6 [live] #704a344f (verified vm:check with that test). The program depends on the proof boxes #839c5060 and #704a344f. Both plans are `Status: proposed` (await operator approval).

**R35** (ASKED:2026-12-06T18:48Z): placement against PLAN-chat-surface is left to the repo's dependency machinery: the program's plans declare `Depends-On` on PLAN-chat-surface.md#CS1 (system prompt), #CS7 (settings button, which carries the R13 mode picker) and #CS10 (English keys), with honest `Owns:` globs; wl_planqueue orders prerequisites first, the worklist verbs refuse work on unfinished prerequisites, and block_plan_concurrency refuses overlapping writers. No manual reordering of Promoted.

**R36** (ASKED:2026-12-06T18:48Z): PLAN-console-private (proposed; its cutover would delete ruleset 12344707) is ignored for now.

**R37** (ASKED:2026-12-06T18:48Z): hold chat-surface's CS11 aiChat translation (and other translation work on strings this program changes) until the single translation wave after tuning (R1); add the mode-picker keys in CS10 first, in English; AI-facing text stays English-only (R7).

**R38** (ASKED:2026-12-06T19:00Z, restored after a misread "ignore" at 19:0xZ): the Rediacc-owned Cloudflare Tunnel per org is NOT usable for this product (operator decision after the cost and limits study, discovery report 14). The open follow-up, open-source projects that run on Cloudflare (as Workers) for connecting a customer's GPU to their cloud account, is settled by R39.

**R39** (ASKED:2026-12-06T19:15Z): the BYO GPU relay is Rediacc's own code on the raw Durable Object API (one DO per org in the regional proxy Worker; the customer's `rdc ai runner connect` dials out over WebSocket on 443, no Cloudflare account or cloudflared needed), learning from hostc (Apache-2.0; borrow code only with its NOTICE): hibernating sockets, stream multiplexing with flow control, SSE passthrough.

**R40** (ASKED:2026-12-06T19:15Z): end-to-end sealing between the org's executor and the runner is ON by default (requests sealed to the runner's key, reply frames sealed back, reusing `sealed-channel.ts`), so the relay and Cloudflare's edge see only ciphertext; it must be compatible with the repo's post-quantum plan.

**R41** (ASKED:2026-12-06T19:15Z): multiple runners per org: ENTERPRISE gets load balancing across runners; every other tier may register a second or more runners, used only as ordered fallbacks; the order is adjustable in the `private/account` UI. This replaces the single-runner rule.

**R42** (ASKED:2026-12-06T19:15Z): every tier with the web console (including self-attested free Professional) may connect runners, under a per-tier share of the executor container slots so free orgs cannot crowd out paying orgs (default share about 8 of 25 per region, to tune).

**R40 note** (2026-12-06T19:15Z): post-quantum compatibility means the relay's sealing uses PLAN-post-quantum.md's hybrid HPKE/X-Wing seal primitive (versioned, so X25519 seals migrate with the rest) and its ML-DSA-65 signatures for the runner's signed connect challenge and key registration; the executor side already sits in that plan's scope (`packages/cli/src/services/serve/crypto.ts`, `services/executor/proxy-sealed-session.ts`). The relay plan carries `Depends-On` on the post-quantum seal and signature boxes (PQ1 to PQ6) rather than adding a second X25519 user.

**R43** (ASKED:2026-12-06T19:23Z): the relay ships only on PLAN-post-quantum's v2 seal (hybrid HPKE/X-Wing, ML-DSA-65); its transport, routing and UI work proceed in parallel, only its release waits for PQ0 to PQ3. The reviewer's five design changes are adopted as the baseline (runner chosen before sealing, fresh per-connection sealing key signed by the runner identity, sender authentication by the executor, admin short-code key confirmation), except the relay location (R46).

**R44** (ASKED:2026-12-06T19:23Z): a runner reconnecting with the same identity key is REFUSED while the older connection still answers pings (safer against copied keys).

**R45-pending** (ASKED:2026-12-06T19:23Z, history, superseded by R45): fallback trigger for non-ENTERPRISE runners: the operator wants the admin to choose the behaviour, and asked what other software offers.

**R46** (ASKED:2026-12-06T19:23Z): the relay lives INSIDE the regional proxy Worker (not a separate Worker); proxy deploys reconnecting runners is accepted, so runners and the executor must handle reconnects cleanly.

**R45** (ASKED:2026-12-06T19:30Z): runner fallback is an admin setting per org: an ordered runner list plus one policy select, offered by tier per R47: "Failover only" (move on only when a higher runner is offline or resting after failures), "Failover and overflow" (also when all its slots are busy, strict order), "Spread" (load balancing, sticky per conversation by rendezvous hashing). Fixed first-version defaults: two failures in a row or a first-byte timeout rest a runner 30 s, then one trial request, rest doubling to 5 min; "slow" is shown, not a trigger; a returning higher runner takes new conversations at once; a conversation stays on its runner until idle 5 min; overflow only between runners serving the same model; changes need step-up and an audit row; the page previews the behaviour in plain language.

**R47** (ASKED:2026-12-06T19:30Z): packaging is the capacity ladder: free Professional 1 runner and 1 conversation at a time; paid Professional 2 runners per licence, Failover only, 2 conversations; Business 4 runners, adds overflow, 6 conversations; Enterprise per quote, Spread, priority when executor capacity is tight. Counts are starting values to tune. No new billing object; a per-runner pass can be added later if demand shows.

**R48** (ASKED:2026-12-06T19:31Z): two cost studies join the discovery before building: (1) measure the executor's cost per turn locally (CPU-ms and memory-seconds while the simulator runs against the local Gemma server), convert to Cloudflare cost per chat-hour, and make it a CI budget in the local GPU check; (2) a feasibility study of letting the executor container sleep while a model streams (hand the wait to the Durable Object) or moving the agent loop into a Worker or Durable Object. Running the loop on the customer's runner was not chosen.

**R49** (ASKED:2026-12-06T19:41Z): container cost path: cheap steps first. C0 now (shorter idle after chat turns); C1 (a smaller LIGHT instance) after the local measurement; parking the container during model streams (A) and moving the loop into a Worker or DO (B) are shelved unless measured model-wait exceeds 40% of awake time on HEAVY.

**R50** (ASKED:2026-12-06T19:41Z): executor idle timing: 45 s after a chat turn, 2 minutes after command work, and a hold of up to 5 minutes while an approval or form card is pending; the web client handles `AI_APPROVAL_UNKNOWN` with a clear "expired, ask again" message (fixes finding M8).

**R51** (ASKED:2026-12-06T20:00Z): R49's trigger is met on the measured numbers (model-wait about 94% of an active chat-hour on HEAVY, about 80% on LIGHT), so a small measured spike settles "sleep while the model streams" (A): wake latency, state handoff cost, and the wait share on the Claude tier; A joins the program after the relay only if the spike confirms a >40% net saving on HEAVY after wake costs. C0 proceeds now.

**R52** (ASKED:2026-12-06T20:16Z): density for small orgs: keep one container per org (the multi-org plan's microVM isolation stays); measure production memory with real SSH and rsync children and N concurrent conversations, then right-size LIGHT where the org's concurrency limit allows (C1), with the out-of-memory-to-HEAVY fallback verified. Shared containers are not pursued.

**R53-direction** (ASKED:2026-12-06T20:16Z, history, superseded by R53): the operator proposed a daily usage budget per free org (about 15 minutes per day), relying on rdc's detached and async jobs so long tasks continue on the machine after the session ends and the user reconnects to see progress; free sessions show a sponsored notice in the TeamViewer style ("this was a sponsored session by Rediacc").

**R53** (ASKED:2026-12-06T20:18Z): free orgs get a daily budget of 15 minutes of executor CONTAINER-AWAKE time (the measurement method is the reviewer's call, settled by R54), keyed per customer (verified email) and reset daily. At the limit the current model step or tool call finishes (never cut mid-call), running commands continue as detached jobs on the machine, and the session closes with what is still running, how to reconnect, and the reset time. The sponsored notice exists; its placement and the upgrade CTA were re-asked and are settled by R55.

**R54** (ASKED:2026-12-06T20:23Z): the free budget follows the reviewer's measurement spec (discovery report 07, "Free budget measurement and CTA"): the OrgExecutor DO's own clock meters container awake time from ready to stop (cold start not charged), whole seconds, 10 s minimum per wake, checkpointed so errors favour the customer; keyed by the org owner's verified email (members and their orgs share it); UTC day; at zero the current step finishes, commands become detached jobs, the container stops (drain capped at 120 s); for free orgs only a 20 s idle tail and a 90 s approval hold (overriding R50 for free orgs) plus an "End session" button. ALL awake time counts (model waits including a slow BYO GPU, tool calls, the idle tail, a pending card, hosted MCP wakes); detached jobs on the machine and direct CLI use never count. No budget meter is shown in the chat; the CTA placement is settled by R55 and the meter placement by R56.

**R55** (ASKED:2026-12-06T20:23Z): free-session upgrade CTA: nothing during work; one quiet line when a session ends ("This was a free session sponsored by Rediacc. Upgrade for unlimited sessions."); at the daily limit a full panel with what is still running (detached jobs), the reset time, Upgrade, and "the CLI has no daily limit"; at most one email a week.

**Defaults note** (2026-12-06T20:23Z): the defaults D-01 to D-30 below stand unless vetoed, adjusted by the rulings: R5 moves the command-card location; R28 sets 64k context for this machine and drops Ministral and other local models from regression; R30 keeps Claude per release; D-12 becomes Gemma per PR plus Claude per release.

**R56** (ASKED:2026-12-06T21:06Z): the free daily budget is shown on the account Usage page (settings tab "usage", `private/account/web/src/pages/UsageOverview.tsx`, one card per meter), not in the chat: a "Sponsored AI sessions" card with today's used and remaining container-awake time out of 15 minutes, the reset time in local time, a note that detached jobs and the CLI do not count, and the Upgrade action. Paid tiers show the same card as "Unlimited". The chat itself still shows no meter (R54); its CTA stays at session end and the limit panel (R55). The card fails independently like the page's other meters.

## Lead decisions (open to operator veto)

Taken by the lead session while the operator was away. Each applies the rulings it names and stands until the operator overrules it; a veto is recorded here as a new line, never by editing the decision.

**L1** (lead decision 2026-12-06T21:31Z; applies R1, R2, R7): three kinds of text. (a) AI-facing text stays English-only (R7). (b) Stable human-facing UI strings a plan adds (labels, error messages, cards, prompts that do not change during tuning) ship with all 13 locales inside that plan, so nothing merges half-translated (R2). (c) Docs and www prose that tuning keeps changing waits for the single translation wave (R1, PLAN-sma-content-translation). Applied to the string boxes of guardrails (GR23), secrets (SC14), command-knowledge (CK10), chat-loop and executor-cost.

**L2** (lead decisions 2026-12-06T21:42Z, from the first independent review round, `discovery/18-fable-round1.md`; each open to veto separately):
(a) public plans and this program folder carry defect ids, `file:line` and the intended fix, but no trigger-level detail of an unfixed hole; that detail lives in `private/ai-lab` under the same ids (review item O1).
(b) on-prem sizing follows the onprem plan's ladder: the largest model first per R32, then a 1x32k floor, 2 slots, 64k, up to 8 slots, 128k, which reproduces R28's 2x64k at 12 GB (O2).
(c) machine and cluster removals require an off-machine copy newer than about 24 h (O3).
(d) the AI model catalog is signed with an offline key, with an `alg` field for the post-quantum migration (O4).
(e) an on-prem `local` provider endpoint is admitted only from an admin allow-list of exact origins (O5).
(f) on-prem and relay docs pages wait for the translation wave (L1 c, O6).
(g) the relay frame codec lives in its own package on the proxy surface, not in `packages/shared` (O7).
(h) no extra mode hold on another member's runner beyond team opt-in; R27 holds (O8).
(i) the www proof records a bench receipt (O10).
**L3** (lead decisions 2026-12-06T21:56Z, from the second independent review round, `discovery/19-fable-round2.md`; each open to veto separately): (a) PR packaging: the security-first boxes move into their own small plan, PLAN-sma-security-first.md, riding its own PR, so they do not wait on the rest of guardrails and secrets (one plan per PR). (b) A read-write shell command (repo_exec) that names a host the user never named is held for a card in every mode, Skip included; this tightens R17 and R15 for that case only. (c) Runner key rotation requires an admin short-code confirmation, never unattended. Also adopted: plan headers carry `no-dep` and dependencies sit on the boxes that need them (no DEPS-WAIVED), and every box `Depends on:` clause is a comma list ending in a period, with labels in the next sentence, because the parser stops at the first ";" or "(" (`.claude/hooks/stop/wl_plandeps.py:892`).

Still open for the operator from L2 (O9): whether the saving from a smaller LIGHT instance doubles the regional caps and the free share or is banked; the plans keep it as an open question.

## Defaults D-01 to D-30

Source: `/home/developer/rag-probe/discovery/QUESTIONS.md`. Each took the recommended option; the operator may veto. The adjustment column applies the defaults note above.

| Id | Default | Adjusted by |
|---|---|---|
| D-01 | command knowledge in one JSON file per command group | R5: location becomes the no-surface package `packages/ai-knowledge/`, outside `packages/shared` |
| D-02 | option rules declared in the command definition, one shared validator in the preAction hook, rules in the contract | |
| D-03 | review depth: AI checks every card claim against source; a human reads every "use X instead" rule and a 10% sample | |
| D-04 | parameter renames on the MCP and chat side only, CLI flags unchanged, old names as hidden aliases for one release | |
| D-05 | backup ref naming decided together with the restore policy | settled with I2, I3 and K3 in the chat-loop and command-knowledge plans |
| D-06 | a generated English page per command, plus a commands section in llms.txt and llms-full.txt (fixes the 1,356 unresolved placeholders) | R2, R7: published with the final translation wave |
| D-07 | shared-code changes batched; at most 4 contract-hash landings; new behaviour lands dark behind a flag | |
| D-08 | cloud search: BM25 plus T1 questions first; vectors on-prem first; a metered embeddings egress route only if measured recall needs it | |
| D-09 | unknown context window defaults to 32k | R28: 64k on the development machine |
| D-10 | J1 and J2 fix-flow wiring: reopen FX4 in PLAN-ai-security-fixes-mobile (ticked on a unit test while unwired) | coordination box in the chat-loop plan |
| D-11 | fix order: J3 ask_user fields (via CS1 sequencing), H1 and K2 refs, K4, I3 and K3 with I2, K1, J1 and J2 last | |
| D-12 | Gemma per PR, Ministral nightly, Claude per release | R28, R30: Gemma per PR plus Claude per release; Ministral dropped |
| D-13 | selective rerun by content key, 20 min cap per PR; over the cap a partial run plus a mandatory nightly full run | |
| D-14 | suite lives in `private/ai-lab`, with a public summary | R3 |
| D-15 | no retries; shrink-only quarantine capped at 5% | |
| D-16 | committed evidence: compact signed summary in the public branch; full traces in ai-lab; nightly audit (X7) | R6 |
| D-17 | latency report-only with an alert; tokens a hard budget | |
| D-18 | model matrix: publish the 12 GB profile only; others "not verified" | |
| D-19 | weights hosted on rediacc-public-data under `ai/`, pinned to Hugging Face sha256; `rdc server bundle --with-ai` opt-in | R33: bundles ship all tiers by default |
| D-20 | a `local` provider profile allowed only in on-prem mode; the cloud base-URL guard stays | |
| D-21 | licence sign-off by the operator from LICENSE files shipped in `licenses/`; a new signing-key purpose; one index per CLI version, mismatch refused | |
| D-22 | NVIDIA userspace offline is a documented customer prerequisite | |
| D-23 | runner registration by org owners and admins with step-up; team chats on an org runner only without a team profile, with a visible badge; runner offline fails with a coded error, no silent fallback | R41, R45: ordered fallbacks are an explicit admin policy |
| D-24 | isolation: unit tests and the static gate on every PR, the two-org bench check at landing | |
| D-25 | scenario pages as a blog category; the operator approves each page | R25 |
| D-26 | English index plus a nightly 13-locale retrieval probe (non-English R@5 89% vs English 87% measured) | R7 |
| D-27 | feedback into scenarios from general notes only, matching existing privacy rulings | |
| D-28 | GPU box down: an operator-signed waiver per PR, recorded, plus a catch-up run when the box returns | |
| D-29 | wave 0 adds a Gemma multi-turn simulator baseline before any tuning, plus hold-out and paraphrase sets so tuning cannot overfit the eval | R10 |
| D-30 | work order: wave 0 pins, baseline, overlay; 1 CLI-only safety fixes and CPU tier; 2 shared landing 1 (policy fixes); 3 Gemma tuning and shared landing 2; 4 GPU receipt and verifier; 5 fix flow and operator class; 6 on-prem AI and BYO docs; 7 translation wave, per-command and scenario pages | mapped onto the ten plans in `04-execution-guide.md` |

## Rulings after the program was committed (operator /ask, 2026-12-07)

**R57** (ASKED:2026-12-07T06:11Z): lead decision L1 (translations: AI-facing text English-only; stable UI strings translated inside their own plan; docs and www prose in the final wave) is confirmed and is no longer open to veto.

**R58** (ASKED:2026-12-07T06:11Z): lead decisions L2 and L3 are confirmed (the security-first PR ships first; a read-write shell command naming an unmentioned host is held even in Skip; machine removal requires a recent off-machine backup; runner key rotation needs an admin short-code confirmation; the rest of L2 and L3 as recorded).

**R59** (ASKED:2026-12-07T06:11Z): open question O9 is settled: if the LIGHT executor shrinks to 512 MiB, the saving buys capacity (about twice the concurrent executors per region for the same budget, and a larger free share), not a lower bill.

**R60** (ASKED:2026-12-07T06:11Z): no per-command pages. The existing single command reference page `https://www.rediacc.com/en/docs/cli-application` stays the one page, and the program improves it: each command's card content (questions, for and not for, use-X-instead) as an anchored section on that page, the page included in llms.txt and llms-full.txt, and its markdown route rendering real text instead of unresolved placeholders. This replaces the per-command page generation and its per-group fallback (CT9 corrected, CT20 added in PLAN-sma-content-translation.md).

**R60 confirmed** (ASKED:2026-12-07T07:36Z): after a measured build (3,341 per-command pages made build:www 3.3 times slower, 1:57 to 5:23, 269% of its 120 s budget, past the Docker website job's 5-minute limit, 373 MB larger, and absent from the search index), the operator keeps the single command reference page. CT20 proceeds, CT9 stays superseded, and the per-command generator is retired.

## Rulings on approvals and shell commands (operator, in the ai side session, 2026-12-22)

**R61** (ASKED:2026-12-22T17:02Z): the signed reversibility table decides when the assistant asks, together with permissions limited in time on a named target. There is no Ask, Auto or Skip picker and no judge model. It replaces C33 and R13, and R27 as far as R27 speaks of modes. The ruling ASKED:2026-12-18T20:49Z stands: an irreversible call on an original always shows its card.

**R62** (ASKED:2026-12-22T17:05Z and ASKED:2026-12-22T17:08Z): a shell command on a fork (`repo exec`) runs without a card only when a safety point exists and the fork's network is fully closed (egress `none`). The default `registry` egress does not count as closed. Anything else asks. It narrows the signed table for `repo exec` on a fork.

**R63** (ASKED:2026-12-22T17:08Z): the safety point of a fork is one commit per request, taken before the first shell command of that request when the fork may hold work. A fork the chat has just made needs none. It replaces the 5-minute window for forks.

**R64** (ASKED:2026-12-22T17:08Z): the trust option is "don't ask on <named fork>", one hour by default and at most eight, with a visible countdown and a stop button. It covers shell commands on that fork whatever its network. It never covers an original or an irreversible call, and an organisation can disable it.

**R65** (ASKED:2026-12-22T19:30Z, "yes, use this rule for both"): an approval card shows one of three risk levels, the same rule as in the messy-user tests. Disaster, red: an original repo deleted or overwritten, or a machine or cluster destroyed. Careful, orange: a fork deleted or overwritten. Normal, plain: a restart, a setting, or anything that can be undone. Original or fork is decided by the repo's recorded identity, never by its name, and a repo that cannot be resolved counts as an original. Red is there to catch people who approve without reading. The card is shown to the operator as a picture before it is built (GR9).

Open before R63 is relied on: whether `repo commit` works on a fork, and whether a busy database opens from such a commit (a live run, worklist). Order: after the simulator work and SF8, together with GR9.
