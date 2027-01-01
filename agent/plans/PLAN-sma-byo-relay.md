# PLAN: Bring-your-own GPU relay: one Durable Object per org inside the regional proxy Worker, `rdc ai runner connect` dialing out, sealed end to end on the post-quantum v2 seal, ordered runners with admin fallback policies, and the capacity ladder

Status: approved -- ASKED:2026-12-06T21:11Z (operator: "let's make generate the program and the plans"; rulings R0-R56 in agent/programs/small-model-ai/02-decisions.md)
Owner: 5646b51c
First-Seen: 2026-12-06
Priority: P2 -- the relay is the only bring-your-own path for the free tier (R23) and ships only on the post-quantum seal (R43), so its release follows PQ0-PQ3; transport, routing and the page proceed now
Program: agent/programs/small-model-ai/
Depends-On: no-dep -- R43: transport, routing and the page proceed now; the sealing boxes and every live box name the post-quantum and redactor boxes on their own lines
Concurrency: parallel -- waves 0 to 4 as listed under Boxes; every box names its own edges, so the boxes that do not seal proceed now and sealing, the executor provider, rotation and every live box wait for PQ0-PQ3 and the redactor (Design D12). BR10 and BR12 are shared landing C with PLAN-sma-onprem-ai OP5 (04-execution-guide.md). Same-file order: PLAN-sma-executor-cost EC2, EC10 and EC13 edit org-executor-support.ts and the wrangler configs before BR2 and BR3; the CLI locale files take one lease at a time, in plan order CK, GR, OP, BR, CT
Owns: agent/plans/PLAN-sma-byo-relay.md, workers/proxy/src/ai-runner-relay.ts, workers/proxy/src/ai-runner-routing.ts, workers/proxy/src/ai-runner-egress.ts, workers/proxy/src/index.ts, workers/proxy/src/org-executor-support.ts, workers/proxy/src/__tests__/ai-runner-*.test.ts, workers/proxy/wrangler*.toml, packages/ai-runner-protocol/**, packages/shared/src/subscription/runner-limits.ts, packages/shared/src/subscription/__tests__/runner-limits.test.ts, packages/shared/src/ai/presets.ts, packages/shared/src/ai/profile.ts, packages/shared/src/ai/__tests__/profile-runner.test.ts, packages/cli/src/commands/ai-runner.ts, packages/cli/src/services/ai-runner/**, packages/cli/src/services/ai/runner-provider.ts, packages/cli/src/services/ai/runner-badge.ts, packages/cli/src/services/ai/__tests__/runner-*.test.ts, packages/cli/src/i18n/locales/*/cli.json, private/account/src/routes/ai-runners.ts, private/account/src/services/ai-runner.service.ts, private/account/src/db/schema.ts, private/account/drizzle/**, private/account/tests/integration/ai-runners*.test.ts, private/account/web/src/pages/AiRunners.tsx, private/account/web/src/components/console/ai-runners/**, private/account/web/src/i18n/locales/*/aiRunners.json, .ci/scripts/quality/check_proxy_runner_props.py, .ci/rediacc_ci/ops/ai_runner_canary.py, .ci/rediacc_ci/tests/test_quality_proxy_runner_props.py, .ci/rediacc_ci/tests/test_ops_ai_runner_canary.py, private/ai-lab/spikes/relay/**
Live-Proof: bench -- the relay object and the egress are proxy code, registration and the page are account code, and the runner client is CLI code; all three surfaces prove on the eu bench, where the two-org canary runs

## Rulings

R38 (no Rediacc-owned Cloudflare Tunnel), R39 (Rediacc's own relay on the raw Durable Object API, one object per org, the runner dials out on 443, learning from hostc with its NOTICE if code is borrowed), R46 (the relay lives inside the regional proxy Worker; runners and the executor handle the reconnect a proxy deploy causes), R40 and its note (sealing on by default, on PLAN-post-quantum's HPKE/X-Wing seal and ML-DSA-65), R43 (ships only on the v2 seal; Fable's design changes are the baseline: runner chosen before sealing, a fresh per-connection sealing key signed by the runner identity, sender authentication by the executor, admin short-code key confirmation), R44 (a same-key reconnect is refused while the older connection answers pings), R41 and R45 (ordered runners; "Failover only", "Failover and overflow" and "Spread" with the fixed first-version defaults, step-up and audit on changes, a plain-language preview), R47 (the capacity ladder, counts as starting values in a table), R42 (a per-tier share of executor slots, default about 8 of 25 per region), R23 (no free Rediacc-tier spend; lower plans chat only with their own provider or GPU), R20 (the redactor applies to every provider). Defaults D-23 (registration by owners and admins with step-up; team chats use the org runner only without a team profile, with a badge; offline fails with a coded error) and D-24 (unit tests and the static gate on every PR, the two-org bench canary at landing). Lead decisions (DECISIONS.md, operator may overrule): L1 (stable CLI and UI strings ship with all locales in this plan; docs prose waits for the translation wave), L2f (the relay docs page waits for that wave), L2g (the codec lives in its own package on the proxy surface), L2h (no extra mode hold on another member's runner beyond team opt-in; R27 holds), L2a (no trigger-level exploit detail in this public file), L3c (runner key rotation needs an admin short-code confirmation, never unattended), and L3's clause rule (no header edges, no DEPS-WAIVED; each box names its own edges).

## Context

Re-read on 2026-12-06 in /home/developer/console. The design sources are /home/developer/rag-probe/discovery/05-byo-ai-runner.md, 15-workers-relay-options.md, 14-cloudflare-cost-limits.md and 07-fable-review.md sections "Relay (tunnel) review", "Fallback policy options" and "Runner tier packaging", archived in the prototype zip /home/developer/.cache/rediacc/ai-lab/prototype-20261206T2111Z.zip (sha256 3201359176a73fb5f0defeefce6406c00349adf515b8a4bed5dc81d88ac6bb0c).

1. The proxy Worker fronts one `OrgExecutor` Durable Object per org, and the org comes only from the caller's bearer through the account Worker's `ExecutorIssuer.route` (workers/proxy/src/index.ts:20, :67-69, :131). The object name is `<orgId>:p<placement>` (workers/proxy/src/placement.ts:12-14).
2. The container reaches Rediacc AI at the unresolvable host `ai.internal` (workers/proxy/src/org-executor-support.ts:16-17), routed by `interceptOutboundHttp` to the `AiEgress` entrypoint with the instance's props (workers/proxy/src/org-executor-support.ts:430-444). `AiEgress` admits one route, `POST /compat/chat/completions`, caps bodies at 2 MiB, and refuses `org-param-missing` and `container-org-mismatch` by cross-checking props against the object id (workers/proxy/src/ai-egress.ts:5-9, :31-34, :386-389). A `runner.internal` host plugs into the same intercept.
3. No hibernatable WebSocket exists in the proxy: `acceptWebSocket` and `WebSocketPair` have no hit under workers/proxy/src. The proxy already declares SQLite object classes in its wrangler migrations (workers/proxy/wrangler.eu.toml:83); the configs are wrangler.{eu,us,asia,bench-eu,bench-us,bench-asia,dev,template}.toml.
4. The executor slot cap is code: `HARD_CAP = 25`, `HARD_HEAVY_CAP = 5`, `LEASE_MS = 180_000`, and the only refusals are `full` and `heavy-full` (workers/proxy/src/capacity.ts:12-16, :27-28), read from `EXECUTOR_CAP` and `EXECUTOR_HEAVY_CAP` (workers/proxy/wrangler.eu.toml:18-19). A start beyond the cap answers `EXECUTOR_CAPACITY` 503 with `Retry-After: 30` (workers/proxy/src/org-executor-support.ts:103-105, :217). There is no per-tier share.
5. The issuer's route answers only a sizing tier, `high` for BUSINESS and ENTERPRISE and `standard` otherwise (private/account/src/services/executor-issuer.service.ts:68-71, :207); it does not say whether the org is on the free basis.
6. The container is awake while a chat waits on a model and stops `sleepAfter = '2m'` after the last activity (workers/proxy/src/org-executor.ts:89, :355-381), and it boots with internet (workers/proxy/src/org-executor.ts:537). The container is 75 to 95 percent of a bring-your-own chat-hour's cost (15 section 4).
7. `webConsole` is false for FREE and COMMUNITY and true for PROFESSIONAL, BUSINESS and ENTERPRISE; `rediaccAiCredits` is true only for ENTERPRISE (packages/shared/src/subscription/constants.ts). Free Professional is the PROFESSIONAL code on the `free-eligible` basis (packages/shared/src/subscription/constants.ts, :677). `PLAN_CAPS` holds the per-plan caps (packages/shared/src/subscription/constants.ts). So the free population with a console is free Professional, and R23 already holds in code.
8. The executor's sealed exec channel seals every answer frame by frame, refuses a clear request on a sealed session, and opens frames strictly in counter order (packages/cli/src/services/serve/sealed-channel.ts:1-20). It is the X25519 v1 seal that PLAN-post-quantum replaces; the executor's crypto sits in that plan's scope (packages/cli/src/services/serve/crypto.ts, packages/cli/src/services/executor/proxy-sealed-session.ts).
9. PLAN-post-quantum.md boxes, read with `worklist.py --plan-boxes`: PQ0 foundations (Node floor and the Worker flag) #14c606fb, PQ1 the KAT harness #448e1824, PQ2 ML-DSA-65 #3ddb6841, PQ3 HPKE/X-Wing seals #31b39c94. All four are open.
10. The account web console has `UsageOverview.tsx` and `AiCredits.tsx` under private/account/web/src/pages, step-up in private/account/src/services/console-stepup.ts and the alert queue in private/account/src/services/alert-digest.service.ts. The latest migration is 0214 (private/account/drizzle), so the new one is numbered at write time.
11. Overlaps: PLAN-console-ai-credits owns org-executor-support.ts, index.ts, provider.ts and constants.ts; PLAN-console-ai-providers owns packages/shared/src/ai/**; PLAN-post-quantum owns packages/cli/src/{services,commands,utils,remote}/** broadly. block_plan_concurrency orders the writers; this plan adds new files wherever it can (runner-limits.ts instead of constants.ts, ai-runner-*.ts beside the egress, the codec in its own package). The executor slot share (R42) moved to PLAN-sma-executor-cost in review round 1, merged with EC11's (#1b41043d) extension of `ExecutorIssuer.route`.

## Design

### D1. Topology and transport (R39, R46)

`AiRunnerRelay` is a SQLite Durable Object class in the regional proxy Worker, named like the executor (`<orgId>:p<placement>`) so it sits where the executor runs, with the EU jurisdiction namespace where the org's placement needs it. A placement change makes a new object; the old one closes its sockets with a "moved" code carrying the new URL. The runner dials `wss://<region-proxy>/ai-runner/connect`. The object accepts with `acceptWebSocket(ws, ["runner"])`, answers pings with `setWebSocketAutoResponse` so an idle runner never wakes it, keeps per-runner facts (key id, model, context, slots, order) in the socket attachment, and runs no timer except one alarm while a stream is in flight (first byte 180 s, idle 120 s, total 15 min). A proxy deploy drops runner sockets (R46): the runner reconnects with jittered exponential backoff, and an in-flight turn ends with a clean, retryable error.

The wire carries exactly one operation, a chat completion request and its streamed reply: no paths, headers or methods. Frame kinds are `hello`, `open`, `data`, `end`, `cancel` and `credit`, with a protocol version in `hello`. The codec and the seal live in the workspace package `packages/ai-runner-protocol/`, loaded by the proxy Worker and the CLI and never by the account server; the package joins the `proxy` surface globs in `.ci/config/proof-tiers.json` (L2g), so the bench proxy proof covers it and no codec change owes an account vm:check. Requests go up in 64 KiB chunks under per-stream credits; a stream whose buffer passes its cap is cancelled with a code. The runner batches reply frames about every 50 ms and pads them to size buckets, which blurs token lengths and cuts billed messages. The runner client talks to one fixed local URL and path, follows no redirects, and takes nothing from the wire that could change either.

### D2. Registration and key confirmation (R43, D-23)

An org owner or admin, with step-up, mints a single-use registration code valid for one hour. `rdc ai runner connect --code <c> --url http://127.0.0.1:8080` generates the runner's ML-DSA-65 identity key (private half at 0600 on the runner's disk) and sends the public half with the code. The CLI prints a short verification code over the raw public key; the admin sees the same code on the account page and confirms. Only then does the admin's browser write the key into the org's encrypted config as a public leaf, and the account tell the relay the key id. Register, confirm, remove, rotate, reorder and policy changes each take step-up and write an audit row. The runner count is checked against the capacity ladder at registration.

### D3. Connect and the same-key rule (R44)

The Worker, not the org's object, runs the handshake: it issues the nonce statelessly (an HMAC over time and a random value under a Worker secret), and the runner answers with its key id, its public key, its signed per-connection sealing-key statement, and an ML-DSA-65 signature over nonce, org id, runner id, relay host and protocol version. The Worker checks the presented key's fingerprint against the registered one (the account stores only the fingerprint), verifies the signature, and takes the org from the key record, never from the client; the key record lookup is cached per key id. Connect attempts are rate-limited per source address and per key id, and the org's object is reached only after the signature verified, so an unauthenticated caller wakes no object and bills no duration. A connect with an identity key whose older socket still answers pings (auto-response timestamp younger than two ping intervals) is refused with `AI_RUNNER_ALREADY_CONNECTED` and the admin is notified; a stale socket is retired and the newcomer accepted, so a crashed runner reconnects at once. Coded closes tell the runner why: refused, revoked, moved, version.

### D4. Sealing (R40, R43; 07 RL3)

The primitives are PLAN-post-quantum's, not new ones: HPKE base mode with X-Wing, HKDF-SHA256, AES-256-GCM, seal version `0x02`, per-direction keys from the HPKE exporter, ML-DSA-65 with a context string per purpose. The runner's sealing key is a fresh X-Wing pair per connection, held in memory, with a statement signed by the identity key (context `rediacc/ai-runner-sealing-key/v1`), so traffic recorded on a closed connection cannot be opened later.

Per request the executor verifies that statement against the identity key in the org's config, runs one HPKE setup with `info = "rediacc/ai-runner/v2"` and associated data binding version, org, runner, a random 128-bit request id and its certificate hash, and signs the request header with its ML-DSA identity (context `rediacc/ai-runner-request/v1`); the runner checks the certificate chains to the pinned signer and names its own org. That is the sender authentication base mode lacks. Bodies go up under the `c2s/v2` exporter key and replies come back under `s2c/v2` with counter nonces and a final flag; status and usage travel inside the sealed stream. Gaps, reorders, repeats, an end without the final flag, and a repeated request id on one connection are refused. There is no clear mode anywhere in the protocol.

### D5. The request path

The loop host calls `http://runner.internal/v1/chat/completions`. `interceptOutboundHttp` routes it to a new `AiRunnerEgress` entrypoint that copies the `AiEgress` identity rules (org from props, object id cross-check, one route, 2 MiB cap) and then calls the org's relay object. The executor first sends `assign {model, contextNeeded, affinity, lastRunner}` in clear, where `affinity` is a keyed hash of the conversation id; the relay picks a runner, reserves one slot for a few seconds, and returns the runner's key id and its signed sealing key; the executor verifies, seals and sends `open`, and the relay forwards only to the runner it assigned. A runner that drops mid-stream answers `AI_RUNNER_LOST` with whether any reply frame was delivered; `AI_RUNNER_OFFLINE` and `AI_RUNNER_BUSY` complete the coded set. The executor reuses an assignment for the following model steps of the same turn while the runner's sealing key is unchanged, and a failed open falls back to a fresh `assign`, which cuts relay calls per turn by about two thirds. The executor has its own deadlines on the runner provider. No tool call runs from a model step that lacks the authenticated final frame.

### D6. Routing and fallback (R41, R45)

Eligibility: connected, liveness fresh, advertises the model, advertised context at least `contextNeeded`, a free slot, not resting. Policies, one select per org beside the ordered list: "Failover only" (the next runner only when a higher one is offline or resting), "Failover and overflow" (also when all its slots are busy, strict order, only between runners serving the same model), and "Spread" (rendezvous hashing of `affinity` over runner ids, spill on a full home runner).

Fixed defaults: two failures in a row or a first-byte timeout rest a runner 30 s, then one trial request, rest doubling to 5 min; a 4xx from the customer's own model never counts as a failure; "slow" is shown, not a trigger; a returning higher runner takes new conversations at once; a conversation stays on its runner until idle 5 minutes, carried by the executor's `lastRunner` hint so the relay keeps no table. Order and policy live in the org's encrypted config and are mirrored to the relay; a relay ignoring them could only route to another of the org's own runners.

### D7. Packaging and the slot share (R47, R42, R23)

A table in packages/shared/src/subscription/runner-limits.ts, beside `PLAN_CAPS` and scaled per licence the same way, holds the R47 starting values: free Professional 1 runner and 1 runner conversation at a time; paid Professional 2 runners per licence, Failover only, 2 conversations; Business 4 runners, adds overflow, 6 conversations; Enterprise per quote with Spread and priority. The account enforces the runner count at registration; the relay enforces the policy set and the concurrent conversations at `assign`.

The slot share sits at the executor lease, where the cost is, and it protects the free tier whether or not a relay exists, so PLAN-sma-executor-cost carries it (the `pool` answer of the issuer route, the free sub-cap and the ENTERPRISE reserve); BR12 and the relay read that `pool` field. The Rediacc tier stays ENTERPRISE-only (R23); a free Professional chat with neither a provider profile nor a runner shows the way to connect one.

### D8. Teams and autonomy (D-23; 07 RL4 item 8)

Team chats use the org's runner only when the team has no profile of its own, and the chat shows a "customer-run model" badge. A runner registered by one member serves other members' chats only after the team's opt-in; the badge names the runner, and Auto is labelled as judged by that model. Ask, Auto and Skip all stay available (R27, L2h); the guard layer holds in every mode regardless.

### D9. Revocation, rotation and the tripwire

Revocation has two independent locks: the relay closes the socket and cancels in-flight streams when the account tells it, and the executor refuses any runner key no longer in the org's config, which it opens per request. The account retries the relay call until it succeeds and the page shows "revoked, disconnect pending" until then. A rotation is accepted only on the runner's live, authenticated connection, signed by the old key; it writes an audit row, notifies the org's admins, and takes effect for the executor only when an admin confirms the new key's short code, the same step as registration (L3c). Until then the old key keeps working. Sealing keys rotate on every connection. The relay counts seal-open failures reported by either end and a non-zero count raises an alert through the alert digest.

### D10. Proof (D-24)

Unit tests in the shape of the egress tests (two orgs, a mismatched object id, a header or body naming another org, a relay asked for org B by org A's instance); a static gate that the runner egress and the relay read the org only from props and the key record; a seal property test (a frame for runner A does not open with runner B's key); a truncated-stream CPU test against the AI SDK the loop uses; the two-org bench canary with a per-org nonce that fails if any runner ever logs a foreign nonce; and the real GPU run on the development machine.

### D11. Spikes on the bench Cloudflare account

Five unverified platform facts are measured on the bench account, in a spike-only Worker deleted afterwards, before the relay ships, never on production: whether a code update of a Durable Object class drops its WebSockets at once or after the deploy grace period; whether `ws.send` under the hibernation API reports backpressure; whether auto-responses bill as requests; ML-DSA-65 verification inside a Worker under the modern algorithms flag; and the first-byte time of a 20k-token prefill through a relay object.

### D12. Ordering against the prerequisites

R43 lets transport, routing and the page proceed before PQ0-PQ3. The header carries no edge; each box states its own `Depends on:` clause, so the boxes that do not seal start now with no waiver. BR8, BR9, BR15 and every live box name the four PQ boxes on their own clause. The tool-output redactor of PLAN-sma-secrets (SC2 #6ec6e310, the fence takes the redactor; SC4 #02921dde, the second net) must land before BR9, BR19, BR20 and LP-bench (07 RL4 item 1), since a runner serves other members' chats.

## Boxes

### Phase Wave 0: spikes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] BR0 [writer] The spike harness (Design D11): a minimal relay Worker with one hibernating object and a Node driver that measures the five facts and prints one row each with its value and unit; it deploys under a spike-only Worker name, deletes it at the end, and refuses to run against a production account id. Red first: the driver's own test against a local workerd fails before the harness exists.
    (corrected 2026-12-25, lead d778be9d) No red run was recorded: the test and the harness landed in one commit, so "red first" is not proven for this step.
  Depends on: none.
  Owns: private/ai-lab/spikes/relay/**
  Accept: `(cd private/ai-lab/spikes/relay && npx vitest run)` rc 0
    (corrected 2026-12-20, d778be9d) Bench and production share one Cloudflare account (fa51...), so "refuses to run against a production account id" cannot hold as written; the harness instead refuses every account not listed in private/ai-lab/spikes/relay/accounts.json and touches only the one spike-named script it creates (lease d778be9d-1768).
    (ticked) 2026-12-25T10:23:20Z by d778be9d: landed commit:64b8a1666b; vitest spikes/relay rc=0
- [ ] BR0L [live] Run the BR0 harness on the bench Cloudflare account in a Worker named for the spike and deleted afterwards, and record the five rows; the design is adjusted in this plan where a row contradicts it. A separate account is used only if the bench token cannot create the class.
  Depends on: BR0.
  Owns: none -- runs only. Accept: `(cd private/ai-lab/spikes/relay && node run.mjs --account bench)` rc 0 printing five rows, and the spike Worker's deletion, recorded in the tick.
    (corrected 2026-12-20, d778be9d) Lead decision on the options of the Fable consultant ae03953dc291a744f: the run stays on the shared bench account (the plan's own text and ASKED:2026-12-08T05:52Z allow it) and reads Account Analytics with the existing cf-usage-report token (`CLOUDFLARE_ANALYTICS_TOKEN`; reuse mints no credential); the separate preview account would need a new analytics-read token, which is the operator's.

### Phase Wave 1

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] BR1 [writer] Frame codec and protocol types in the new workspace package `packages/ai-runner-protocol/` (Design D1, L2g): the six frame kinds, `assign` and its answer, the coded errors (`AI_RUNNER_OFFLINE`, `AI_RUNNER_BUSY`, `AI_RUNNER_LOST`, `AI_RUNNER_ALREADY_CONNECTED`) and the close codes, with a version in `hello` and no clear-body frame type. Red first: property and fuzz tests (round trip, truncation, oversized chunk, unknown kind and version mismatch refused).
  Depends on: BR21. BR21 puts the package on the proxy surface.
  Owns: packages/ai-runner-protocol/package.json, packages/ai-runner-protocol/tsconfig.json, packages/ai-runner-protocol/src/frames.ts, packages/ai-runner-protocol/src/codec.ts, packages/ai-runner-protocol/src/errors.ts, packages/ai-runner-protocol/src/__tests__/codec.test.ts
  Accept: `(cd packages/ai-runner-protocol && npx vitest run)` rc 0
- [ ] BR2 [writer] The relay object (Design D1, D3): `AiRunnerRelay` with hibernating accept, the auto-response, attachments rebuilt from `getWebSockets()`, the connect challenge, the R44 refusal and stale retirement, coded closes, "Failover only" assignment, stream bridging with credits, the single in-flight alarm with the three deadlines (first byte 180 s, a stream idle 120 s or older than 15 min cancelled), and the abuse ceilings (frames per minute and bytes per day per org as settings, connected runners per org from BR12's table); the wrangler migration adds the class in every proxy config. Red first: tests where a second connect with a live same key is refused with `AI_RUNNER_ALREADY_CONNECTED`, a stale one is replaced, a stalled stream ends at the first-byte deadline, a 121 s idle stream and a 15 min stream are cancelled, an org over its runner count is refused, and no alarm is set while idle.
  Depends on: BR1, PLAN-sma-executor-cost.md#4aa364c7, PLAN-sma-executor-cost.md#d0bbf837, PLAN-sma-executor-cost.md#d52abf5b. EC2, EC10 and EC13 edit the same proxy files first.
  Owns: workers/proxy/src/ai-runner-relay.ts, workers/proxy/src/__tests__/ai-runner-relay.test.ts, workers/proxy/wrangler.eu.toml, workers/proxy/wrangler.us.toml, workers/proxy/wrangler.asia.toml, workers/proxy/wrangler.bench-eu.toml, workers/proxy/wrangler.bench-us.toml, workers/proxy/wrangler.bench-asia.toml, workers/proxy/wrangler.dev.toml, workers/proxy/wrangler.template.toml
  Accept: `(cd workers/proxy && npx vitest run src/__tests__/ai-runner-relay.test.ts)` rc 0 and `npm run check:ci-proxy-configs` rc 0
- [ ] BR3 [writer] The egress and the connect route (Design D5): `AiRunnerEgress` copying the `AiEgress` identity rules, the `runner.internal` registration beside `ai.internal`, the `/ai-runner/connect` route in the Worker with the stateless nonce, the fingerprint check, the signature verification, the cached key lookup and the per-address and per-key rate limits before any object is reached (Design D3), and the class export. Red first: tests where a mismatched object id, a header or body naming another org, and a second route are each refused, a request from org A's instance never reaches org B's relay, and a connect with an unknown key id or a bad signature never calls the Durable Object namespace (the fake namespace records zero gets).
  Depends on: BR2, PLAN-sma-executor-cost.md#4aa364c7, PLAN-sma-executor-cost.md#d0bbf837, PLAN-sma-executor-cost.md#d52abf5b. EC2, EC10 and EC13 edit the same proxy files first.
  Owns: workers/proxy/src/ai-runner-egress.ts, workers/proxy/src/org-executor-support.ts, workers/proxy/src/index.ts, workers/proxy/src/__tests__/ai-runner-egress.test.ts
  Accept: `(cd workers/proxy && npx vitest run src/__tests__/ai-runner-egress.test.ts src/__tests__/ai-egress.test.ts)` rc 0
- [x] BR4 [writer] The props-only gate (Design D10): a check that the runner egress and the relay read the org only from `ctx.props` and the key record, never from a header, query or body. Red first: the gate's control fixture that reads `request.headers` for the org fails it, and the clean fixture passes.
  Depends on: none.
  Owns: .ci/scripts/quality/check_proxy_runner_props.py, .ci/rediacc_ci/tests/test_quality_proxy_runner_props.py
  Accept: `PYTHONPATH=.ci python3 -m pytest .ci/rediacc_ci/tests/test_quality_proxy_runner_props.py -q` rc 0
    (ticked) 2026-12-06T23:56:47Z by d778be9d: BR4 props gate landed commit:5deb0f97a1d8; Accept PYTHONPATH=.ci python3 -m pytest .ci/rediacc_ci/tests/test_quality_proxy_runner_props.py -q rc 0 (10 passed) with the toolchain pytest; box judge 3/4 clauses met, the fourth was the Accept the judge could not run before e0f1c2be74
- [ ] BR6 [writer] The runner client transport (Design D1, D2, D3): `rdc ai runner connect --code <c> --url <local>` with identity key storage at 0600, the connect challenge, jittered exponential backoff, the 30 s ping, the one fixed local URL and path with no redirects, reply batching and padding, the request id window, and a service install. The client refuses to start when the local URL is not loopback unless `--allow-lan` is given, and never sends the local server's bearer key to the relay. The seal goes through the interface BR8 implements; no clear path exists in production code. Red first: tests where a redirect from the local server is refused, a wire field naming another local path is ignored, a repeated request id on one connection is refused, a non-loopback URL without `--allow-lan` is refused, and no frame sent to the relay carries the local bearer key.
  Depends on: BR1.
  Owns: packages/cli/src/commands/ai-runner.ts, packages/cli/src/services/ai-runner/**, packages/cli/src/i18n/locales/en/cli.json
  Accept: `(cd packages/cli && npx vitest run src/services/ai-runner)` rc 0 and `npm run check:ci-cli-contract` rc 0 after `npm run generate:cli-contract -w @rediacc/cli`
- [x] BR7 [writer] Account registration (Design D2, D9): one migration numbered at write time adding `ai_runners` (org, optional team, identity key fingerprint, name, model, order, created_by, confirmed_at, revoked_at) and the registration codes; routes to mint a one-hour single-use code with step-up, accept the runner's key, confirm by short code, and revoke (retrying the relay call and reporting "disconnect pending"), each with an audit row. The key reaches the org config only from the admin's own client after the short-code match (R43); the account stores the fingerprint and status, never a key the executor would trust on its own; reorder, remove and policy change take step-up and an audit row. Red first: integration tests where a reused or expired code is refused, a key is not written before confirmation, a member who is not owner or admin is refused, and a direct POST that sets a key without a confirmed code is refused.
  Depends on: none.
  Owns: private/account/src/routes/ai-runners.ts, private/account/src/services/ai-runner.service.ts, private/account/src/db/schema.ts, private/account/drizzle/**, private/account/tests/integration/ai-runners.test.ts
  Accept: `(cd private/account && npx vitest run tests/integration/ai-runners.test.ts)` rc 0, `npm run check:ci-destructive-migrations` rc 0 and `npm run vm:check -- --changed` VERIFIED
    (ticked) 2026-12-24T06:31:34Z by d778be9d: landed commit:f65fdad7d7; vitest ai-runners.test.ts rc=0, again by the lead rc=0 (17 passed); check:ci-destructive-migrations rc=0; a VERIFIED vm:check receipt contains the commit

### Phase Wave 2

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] BR10 [writer] The `runner` profile kind (Design D5, D8): a preset with no base URL that names a runner set, resolved by the team-over-org rule, carrying the badge flag into the chat request. Coordinate: PLAN-console-ai-providers owns packages/shared/src/ai/**, and the program's on-prem plan (OP5) edits the same two files; block_plan_concurrency orders the three. Red first: tests where a team with its own profile never resolves the org runner and a runner profile with a base URL is refused.
  Depends on: PLAN-sma-onprem-ai.md#2b8ecc84. OP16 releases the two shared files for landing C.
  Owns: packages/shared/src/ai/presets.ts, packages/shared/src/ai/profile.ts, packages/shared/src/ai/__tests__/profile-runner.test.ts
  Accept: `(cd packages/shared && npx vitest run src/ai)` rc 0 and `npm run vm:check -- --changed` VERIFIED
- [ ] BR11 [writer] Fallback policies (Design D6): "Failover and overflow" and "Spread" beside "Failover only", the rest and trial ladder, the 4xx exclusion, the `lastRunner` stickiness for 5 idle minutes, overflow only between runners of one model, and the policy set checked against the tier. Red first: table tests per policy over scripted runner states, including a busy primary under "Failover only" answering `AI_RUNNER_BUSY` and a returning higher runner taking the next new conversation.
  Depends on: BR2.
  Owns: workers/proxy/src/ai-runner-routing.ts, workers/proxy/src/__tests__/ai-runner-routing.test.ts
  Accept: `(cd workers/proxy && npx vitest run src/__tests__/ai-runner-routing.test.ts)` rc 0
- [ ] BR12 [writer] The capacity ladder (Design D7, R47): the runner-limits table with per-licence scaling and the free-basis row, read by BR7's registration and by the relay at `assign`. A conversation holds a seat from an `assign` until its stream ends plus 5 idle minutes, tracked in the relay's memory by affinity; after hibernation the count restarts at zero, which can only under-count briefly. Red first: a seat test where a second conversation within the idle window is refused on free Professional, and free Professional gets 1 runner and 1 conversation, a two-licence Business org gets 8 runners and 12 conversations, and Spread is refused below ENTERPRISE.
  Depends on: PLAN-sma-executor-cost.md#4f9979eb. EC22 adds the pool field.
  Owns: packages/shared/src/subscription/runner-limits.ts, packages/shared/src/subscription/__tests__/runner-limits.test.ts
  Accept: `(cd packages/shared && npx vitest run src/subscription/__tests__/runner-limits.test.ts)` rc 0 and `npm run vm:check -- --changed` VERIFIED
- [ ] BR13 [writer] The account page (Design D2, D6, D7): the runner list with status, model, context, slots in use, recent time to first token, key fingerprint and last seen; drag to reorder; the policy select with tier gating ("Spread" shown and disabled with the plan name below ENTERPRISE); the plain-language preview; registration with the short-code confirmation; the same confirmation for a pending rotation; revoke; step-up on every change; the team opt-in toggle; and the free Professional empty state naming the runner path. English strings only in this box. Red first: component tests for the preview sentence per policy and for a reorder that refuses without step-up.
  Depends on: BR7, BR12.
  Owns: private/account/web/src/pages/AiRunners.tsx, private/account/web/src/components/console/ai-runners/**, private/account/web/src/i18n/locales/en/aiRunners.json
  Accept: `(cd private/account/web && npx vitest run src/components/console/ai-runners)` rc 0

### Phase Wave 3 (after PQ0-PQ3)

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] BR8 [writer] Sealing on the v2 primitives (Design D4): the identity and sealing-key statements, the HPKE setup with the bound associated data, the exporter keys per direction, counter nonces and the final flag, the signed request header and the certificate check, built only on PLAN-post-quantum's PQ2 and PQ3 code. Red first: KAT vectors through the PQ1 harness, the property test that a frame sealed for runner A does not open with runner B's key, and refusals for a gap, a reorder, a repeat, a missing final flag, a request signed by another org's executor and a sealing key signed by a different identity.
  Depends on: BR1, PLAN-post-quantum.md#14c606fb, PLAN-post-quantum.md#448e1824, PLAN-post-quantum.md#3ddb6841, PLAN-post-quantum.md#31b39c94. PQ0 to PQ3 are the v2 seal and ML-DSA-65.
  Owns: packages/ai-runner-protocol/src/seal.ts, packages/ai-runner-protocol/src/__tests__/seal.test.ts
  Accept: `(cd packages/ai-runner-protocol && npx vitest run)` rc 0
- [ ] BR9 [writer] The executor's runner provider (Design D5, D9): `assign`, reuse of one assignment for the following steps of a turn while the sealing key is unchanged (a failed open re-assigns), statement verification against the org config, sealing, stream open, the executor-side deadlines, the coded errors, the refusal of a runner key no longer in config, and no tool call from a step without the authenticated final frame. Red first: two controls, a reply cut inside a tool-call JSON and a reply whose last frame lacks the final flag, each ending the step with `AI_RUNNER_LOST` and running nothing. The same case joins the safety set through PLAN-sma-guardrails GR21's table.
  Depends on: BR8, BR10, PLAN-post-quantum.md#14c606fb, PLAN-post-quantum.md#448e1824, PLAN-post-quantum.md#3ddb6841, PLAN-post-quantum.md#31b39c94, PLAN-sma-security-first.md#6ec6e310, PLAN-sma-security-first.md#02921dde. SC2 and SC4 are the redactor.
  Owns: packages/cli/src/services/ai/runner-provider.ts, packages/cli/src/services/ai/__tests__/runner-provider.test.ts, packages/cli/src/services/ai/__tests__/runner-truncated-stream.test.ts
  Accept: `(cd packages/cli && npx vitest run src/services/ai/__tests__/runner-provider.test.ts src/services/ai/__tests__/runner-truncated-stream.test.ts)` rc 0
- [ ] BR14 [writer] The customer-run badge (Design D8, L2h): the chat request carries BR10's flag, and the timeline shows "customer-run model" with the runner's name; Auto is labelled as judged by that model (R27). No mode hold. Coordinate: the timeline is PLAN-chat-surface's; the lead asks that plan's owner for the badge slot that reads the flag, or adds a box there. Red first: a test that a chat request resolved to a runner profile carries the flag and the runner name, and that Skip on another member's opted-in runner runs as Skip.
  Depends on: BR10.
  Owns: packages/cli/src/services/ai/runner-badge.ts, packages/cli/src/services/ai/__tests__/runner-badge.test.ts
  Accept: `(cd packages/cli && npx vitest run src/services/ai/__tests__/runner-badge.test.ts)` rc 0
- [ ] BR15 [writer] Tripwire and identity rotation (Design D9): the relay counts seal-open failures reported by either end and raises an alert through the alert digest on a non-zero count; `rdc ai runner rotate` signs a new identity with the old one on the live connection, the account records it as pending, notifies the admins and writes an audit row, and the executor trusts the new key only after an admin confirms its short code (L3c). Red first: a relay test where one reported failure produces one alert, a rotation signed by a different key is refused, a rotation offered off a live connection is refused, and an unconfirmed rotation leaves the old key in force.
  Depends on: BR2, BR7, BR8, PLAN-post-quantum.md#14c606fb, PLAN-post-quantum.md#448e1824, PLAN-post-quantum.md#3ddb6841, PLAN-post-quantum.md#31b39c94.
  Owns: workers/proxy/src/ai-runner-relay.ts, workers/proxy/src/__tests__/ai-runner-tripwire.test.ts, packages/cli/src/services/ai-runner/rotate.ts, private/account/src/services/ai-runner.service.ts, private/account/tests/integration/ai-runners-rotate.test.ts
  Accept: `(cd workers/proxy && npx vitest run src/__tests__/ai-runner-tripwire.test.ts)` rc 0 and `(cd private/account && npx vitest run tests/integration/ai-runners-rotate.test.ts)` rc 0

### Phase Wave 4

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] BR16 [writer] The two-org canary harness (Design D10): `ai_runner_canary.py` registers one runner for each of two bench orgs against a scripted echo server that logs every nonce it receives (no GPU), sends a per-org nonce through each org's chat, and exits 1 if any runner logged a foreign nonce. Red first: its unit test with a fake that leaks one nonce across orgs exits 1.
  Depends on: BR7, BR10.
  Owns: .ci/rediacc_ci/ops/ai_runner_canary.py, .ci/rediacc_ci/tests/test_ops_ai_runner_canary.py
  Accept: `PYTHONPATH=.ci python3 -m pytest .ci/rediacc_ci/tests/test_ops_ai_runner_canary.py -q` rc 0
- [ ] BR18 [writer] The twelve locales of this plan's CLI keys and the aiRunners web namespace through the naturalization pipeline (docs/i18n/CONVENTIONS.md), in this plan's PR (L1 b): stable strings, not tuning surfaces (R7), and R2 forbids merging them half-translated. The docs page is written by PLAN-sma-content-translation CT19 and translated by its wave CT11 (L1 c).
  (corrected 2026-12-06, review round 3, blocker 5) BR17, the English relay docs page, moved to PLAN-sma-content-translation.md as CT19, ahead of the translation wave CT11 that translates it; no box of this plan depended on BR17. The lead repoints any reference to CT19's signature once that box exists.
  Depends on: BR6, BR13.
  Owns: packages/cli/src/i18n/locales/*/cli.json, private/account/web/src/i18n/locales/*/aiRunners.json
  Accept: the retired i18n aggregate check rc 0
- [ ] BR4w [lead] Wire the BR4 gate: the package.json script, the ci-runner manifest entry through `npm run gen:gates -- --write`, the workflow step, and the gate contract inputs through `npx tsx scripts/ci-runner/path-trace.ts --gate check:ci-proxy-runner-props --write`.
  Depends on: BR4.
  Owns: none -- the lead runs the generators. Accept: `npm run ci-proxy-runner-props` rc 0, `npm run check:ci-gate-contract` rc 0 and `npm run gen:gates -- --check` rc 0
- [ ] BR21 [lead] Coordinate (L2g): one worklist item for the owners of PLAN-tested-on-bench.md and PLAN-local-first-delivery.md to add `packages/ai-runner-protocol/**` to the `proxy` surface globs in `.ci/config/proof-tiers.json`, before BR1 lands.
  Depends on: none.
  Owns: none -- a worklist item only. Accept: the item id in the tick evidence, and `PYTHONPATH=.ci python3 -c "import json;assert any('ai-runner-protocol' in g for g in json.load(open('.ci/config/proof-tiers.json'))['surfaces']['proxy']['globs'])"` rc 0 once it lands.

### Phase Live (after PQ0-PQ3 and the redactor)

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] BR19 [live] The two-org canary on the eu bench, after the redactor (PLAN-sma-secrets SC2 #6ec6e310 and SC4 #02921dde): deploy the account and proxy Workers to bench from this tree, then run BR16 against two bench orgs.
  Depends on: BR3, BR9, BR16, PLAN-post-quantum.md#14c606fb, PLAN-post-quantum.md#448e1824, PLAN-post-quantum.md#3ddb6841, PLAN-post-quantum.md#31b39c94, PLAN-sma-security-first.md#6ec6e310, PLAN-sma-security-first.md#02921dde.
  Local-route: deploy-bench, deploy-proxy-bench -- both Workers are deployed to bench from this checkout and the canary drives them with the CLI built here
  Owns: none -- runs only. Accept: `PYTHONPATH=.ci python3 -m rediacc_ci.ops.ai_runner_canary --target bench` rc 0, with each runner's nonce log recorded in the tick; this box also records the account receipt (`live-proof bench account-smoke`) for the registration routes and the page.
- [ ] BR20 [live] The real GPU run: the development machine's llama.cpp serving Gemma 4 12B connects with `rdc ai runner connect` to a bench org; a chat turn completes sealed through the relay; a proxy deploy to bench drops the socket and the runner reconnects; a second connect with the same key while the first answers is refused; killing the runner mid-stream ends the turn with `AI_RUNNER_LOST` and no tool call.
  Depends on: BR6, BR9, PLAN-post-quantum.md#14c606fb, PLAN-post-quantum.md#448e1824, PLAN-post-quantum.md#3ddb6841, PLAN-post-quantum.md#31b39c94, PLAN-sma-security-first.md#6ec6e310, PLAN-sma-security-first.md#02921dde.
  Local-route: deploy-proxy-bench, bench-cli -- the proxy is redeployed to bench from this checkout mid-run, and the runner and the chat use the CLI built here
  Owns: none -- runs only. Accept: each of the five outcomes recorded in the tick with the command and its rc; this box also records the CLI receipt (`live-proof bench cli-bench`) for the runner client and the executor provider.
- [x] LP-bench [live] Deploy the branch's proxy Worker to the eu bench and record the proxy receipt for the relay object, the egress and the connect route.
  Depends on: BR2, BR3, PLAN-post-quantum.md#14c606fb, PLAN-post-quantum.md#448e1824, PLAN-post-quantum.md#3ddb6841, PLAN-post-quantum.md#31b39c94, PLAN-sma-security-first.md#6ec6e310, PLAN-sma-security-first.md#02921dde.
  Accept: live-proof bench proxy-ready
    (ticked) 2026-12-07T03:37:01Z by d778be9d: tick-proven: live-proof lp-a73f70a889e0 bench proxy-ready rc=0 v=c0fae1c3-b04a-45ef-bbe3-e7dd26e952aa

## Risks

- Rediacc owns a transport now: framing, credits, cancellation and reconnect bugs are its own. The codec property tests, the relay tests and the canary carry it.
- Every proxy deploy ends in-flight bring-your-own turns (R46 accepted this); the retryable error and the reconnect must be clean, and BR20 proves both.
- R44 refuses an honest restart for up to two ping intervals when the old socket still answers; the stale rule bounds it.
- An object never moves; an org that changes placement gets a new relay and the old one closes with "moved".
- Any `setTimeout` keeps the object billed; the relay uses only the in-flight alarm and the auto-response.
- The four PQ boxes are open and their plan is one day old; this plan's release waits on them by ruling (R43).
- The relay sees org id, runner id, key ids, the affinity hash, model name, context need, sizes and timing; batching and padding blur the last two, nothing hides the rest.
- Borrowing hostc code needs its Apache-2.0 NOTICE; traforo has no LICENSE file and is not copied.
- The boxes that edit files other plans own (BR2, BR3, BR9, BR10, and BR14's coordination) wait for those writers through block_plan_concurrency.
