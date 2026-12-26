# 03. External research

Facts the discovery reports fetched from outside sources on 2026-12-06, plus the local measurements that serve as research inputs. Each bullet names its source and the discovery report it came from (reports live in `/home/developer/rag-probe/discovery/` and inside the prototype zip). "(est.)" marks an estimate; "unconfirmed" marks a claim no fetched page stated. Prices and limits change: a writer re-checks a load-bearing fact against the live page before building on it.

Shortened paths: `cf1/` is `developers.cloudflare.com/cloudflare-one/`, `wvpc/` is `developers.cloudflare.com/workers-vpc/`; other bare Cloudflare paths sit under `developers.cloudflare.com/`.

## 1. Cloudflare Containers (executor cost)

- Memory $0.0000025 per GiB-second beyond 25 GiB-h a month; CPU $0.000020 per vCPU-second beyond 375 vCPU-min; disk $0.00000007 per GB-second beyond 200 GB-h. Source: `containers/pricing/` (report 14).
- Memory and disk bill on the provisioned instance size; CPU bills on active use in 10 ms steps; "Charges stop after the container instance goes to sleep"; no minimum charge per start is named. Source: `containers/pricing/` (report 17).
- Egress $0.025 per GB in NA and EU, 1 TB included. Source: `containers/pricing/` (report 14).
- Account limits 60 TiB concurrent memory and 15,000 concurrent vCPU; custom-size minimums 1/16 vCPU, 256 MiB, 2 GB disk. Source: `containers/platform-details/limits/` (reports 14, 17).
- Cold starts "can often be in the 1-3 second range"; after sleep the disk is fresh from the image; `ctx.container.running` turns true before the process is ready; snapshots cover the filesystem only. Sources: `containers/platform-details/architecture/`, `containers/faq/`, `containers/platform-details/` (report 17).
- Derived (est.): LIGHT (0.25 vCPU, 1 GiB, 4 GB) about $0.0100 per awake hour for memory and disk; HEAVY (`standard-1`, 1/2 vCPU, 4 GiB, 8 GB) about $0.038; parking a container breaks even at about 15-20 s of wait (report 17).

## 2. Workers, Durable Objects, R2, Workers AI, AI Gateway, Vectorize

- Workers Paid: $5 a month minimum, 10M requests then $0.30 per million, 30M CPU-ms then $0.02 per million; no duration charge for a plain Worker; deploys give existing connections up to 20 minutes of grace. Sources: `workers/platform/pricing/`, `workers/platform/limits/` (reports 14, 15, 17).
- Durable Objects: 1M requests a month then $0.15 per million; 400,000 GB-s then $12.50 per million GB-s on the 128 MB allocation; 5 GB-month storage; SQLite rows written $1.00 per million after 50M. WebSocket messages count as requests at 20:1; the docs' example of 100 objects with 100 hibernatable connections costs $20.65 a month. Source: `durable-objects/platform/pricing/` (reports 14, 15).
- Hibernation: idle objects accrue no duration charge; alarms, requests and timers prevent it; in-memory state resets; attachments are capped at 16,384 bytes; `setWebSocketAutoResponse` answers keepalives without waking the object; pending I/O keeps an object billed for up to 15 minutes. Sources: `durable-objects/best-practices/websockets/`, `durable-objects/api/state/`, `durable-objects/platform/pricing/` (reports 15, 17).
- Per-object limits: 32 MiB per received WebSocket message, a soft 1,000 requests per second, 32,768 WebSocket connections; wall time unlimited while the caller stays connected. An object is created near its first `get()` and does not move; `jurisdiction("eu")` pins it, though the id is logged outside the jurisdiction. Sources: `durable-objects/platform/limits/`, `durable-objects/reference/data-location/` (report 15).
- `connect()` gives raw TCP from Workers; private IPs are blocked. Source: `workers/runtime-apis/tcp-sockets/` (report 17).
- R2 Standard $0.015 per GB-month, Class A $4.50 per million, Class B $0.36 per million, free egress, 10 GB-month free. Source: https://developers.cloudflare.com/r2/pricing/ (report 04).
- Workers AI: 10,000 neurons a day free; gemma-3-12b-it $0.345 per M input and $0.556 per M output; `@cf/baai/bge-m3` $0.0118 per M input tokens. Sources: `workers-ai/platform/pricing`, `workers-ai/models/bge-m3` (reports 05, 02).
- AI Gateway core features are free. Logs can include prompt and response; the per-request opt-outs are `cf-aig-collect-log: false` and `cf-aig-collect-log-payload: false`; Unified Billing requests are always logged, without bodies; gateway DLP can only flag or block. Sources: `ai-gateway/reference/pricing/`, https://developers.cloudflare.com/ai-gateway/observability/logging/, https://developers.cloudflare.com/ai-gateway/features/dlp/set-up-dlp/ (reports 14, 08). This supports R22; the header is re-checked at build time as R22 requires.
- Vectorize with bge-m3 about $0.66 a month at 100k queries, a full re-embed about $0.04 (est.); AI Search bills $0.75 per 1,000 queries after 1,000 free. Source: the discovery report (no URL).

## 3. Cloudflare Tunnel, Access and Workers VPC (the route R38 rejected)

- 1,000 tunnels per account, 25 active replicas per tunnel, 50,000 routes; Tunnels for Platforms: first 1,000 free, then $4.50 per tunnel per month. Sources: `cf1/account-limits/`, `tunnel/features/tunnels-for-platforms/` (reports 10, 11, 14).
- After a tunnel token rotation, connectors holding the old token cannot open new connections but connected replicas stay up; deleting a tunnel needs zero active connections; connectors are listed by `client_id`. Sources: `cf1/networks/connectors/cloudflare-tunnel/configure-tunnels/remote-tunnel-permissions/`, the `cfd_tunnel` API pages (reports 10, 11, 14).
- Cloudflare API rate limit 1,200 requests per 5 minutes per user, then a 5-minute block. Source: `fundamentals/api/reference/limits/` (report 14).
- Quick Tunnels: up to 200 in-flight requests, no SSE, no uptime guarantee. Source: the trycloudflare page (report 10).
- Workers VPC is free in beta with no post-beta price stated; 1,000 VPC Services per account; requires QUIC; bindings are static wrangler config. Whether Containers or Durable Objects can use `vpc_services`, and whether SSE works through it, is unconfirmed. Sources: `wvpc/reference/limits/`, `wvpc/llms-full.txt`, `wvpc/configuration/vpc-services/` (reports 10, 11, 14).
- No tunnel schedule or time cap was found on the fetched pages, so a per-org daily cap would be Rediacc-side metering (report 11). Together with the per-tunnel price this led to R38.

## 4. GitHub (the merge check and required checks)

- Self-hosted runners stay free and do not reduce included minutes. Sources: https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions, https://docs.github.com/en/billing/concepts/product-billing/github-actions (reports 03, 07).
- GitHub says self-hosted runners "should almost never be used for public repositories". Source: https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions (report 03). This is why R6 rules out a self-hosted runner.
- Runner groups beyond the default need the Team plan; jobs go to any available runner carrying all labels, with no priority. Sources: https://docs.github.com/en/actions/hosting-your-own-runners/managing-self-hosted-runners/managing-access-to-self-hosted-runners-using-groups, https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/use-in-a-workflow (reports 03, 07).
- Commit statuses: `POST /repos/{owner}/{repo}/statuses/{sha}`, states `error|failure|pending|success`, 1,000 per sha and context, push access required; check runs can be written through REST only by GitHub Apps. Sources: https://docs.github.com/en/rest/commits/statuses, https://docs.github.com/en/rest/checks/runs (report 03).
- Required status checks accept checks or commit statuses; an expected source can be pinned; admins are exempt by default. Sources: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches, https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets (report 03).
- The rulesets page names Team and Enterprise and is silent on Free; the console, a public repo, already enforces required checks through ruleset 12344707. Source: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets (report 03).

## 5. Models and licences

- Gemma 4 is Apache 2.0, the first Gemma family under that licence. Source: https://opensource.googleblog.com/2026/03/gemma-4-expanding-the-gemmaverse-with-apache-20.html (report 04). The redirect from https://ai.google.dev/gemma/terms was not trusted; the LICENSE shipped with each GGUF is read at build time (D-21). Specialist variants staying under the Gemma Terms comes from a secondary source.
- Ministral 3 14B (`Ministral-3-14B-Instruct-2512`) is Apache 2.0. Source: https://huggingface.co/mistralai/Ministral-3-14B-Instruct-2512 (report 04).
- bge-m3 is MIT, multilingual, 1024 dimensions. Source: https://huggingface.co/BAAI/bge-m3 (report 04).
- llama.cpp as MIT is recalled, not fetched; the NVIDIA CUDA EULA was not fetched (report 04). Both are checked before the bundle ships.
- Gemma 4 sizes E4B, 12B, 26B-A4B (MoE) and 31B. Weight files: E4B QAT Q4_0 5.15 GB, 12B QAT Q4_0 6.98 GB, 26B-A4B QAT Q4_0 14.44 GB, 31B Q4_K_M 18.32 GB. Tau2: 31B 76.9%, 12B 69.0%, 26B-A4B 68.2%, E4B 42.2%. Source: the Hugging Face model cards, e.g. huggingface.co/google/gemma-4-31B-it (report 12).
- Prompt caching: changing tool definitions invalidates Anthropic's cache, and a custom search tool can return `tool_reference` blocks without touching the prefix; OpenAI advises stable tool definitions and order. Sources: platform.claude.com/docs/en/build-with-claude/prompt-caching, the tool-search-tool page, developers.openai.com/api/docs/guides/prompt-caching (report 02). This is the basis of R24's append-only tool set.

## 6. llama.cpp and VRAM sizing (on-prem auto sizing)

- Image `ghcr.io/ggml-org/llama.cpp:server-cuda` is a floating tag, 7.11 GB uncompressed; on 2026-12-06 it resolved to `sha256:7f8c400f...75ffd41` (build b13024-2ed8d0971). The full digest is read again when PLAN-sma-foundation pins it (reports 03, 04).
- Development flags: `--ctx-size 131072 --parallel 2 --flash-attn on -ngl 999 --jinja` (report 03). The `--no-mmap` flag is refused by the current image; `--load-mode none` replaces it (finding G1).
- `--fit on` is the default; `--fit-target` defaults to 1024 MiB and `--fit-ctx` to a 4096 minimum; `llama-fit-params` prints adjusted arguments, though whether the pinned image ships it is unverified. Source: llama.cpp `tools/server/README.md`, `tools/fit-params/README.md` (report 12).
- Sizing formula: need = W + S x (C x g + cells_swa(C) x s) + O + E, KV bytes per element f16 2, q8_0 34/32, q4_0 18/32, margin max(768 MiB, 5%). The SWA cache and Gemma 4 shared-KV layer counts follow `src/llama-kv-cache-iswa.cpp:73` and `src/models/gemma4.cpp:8-17` (report 12).
- KV per token: 12B 16 KiB global (about 1.5 GiB per 64k slot); 31B 80 KiB (about 6.2 GiB per 64k slot); Ministral 3 14B 160 KiB with no SWA (10 GiB per 64k slot) (report 12).
- Calibration, measured locally: 12B QAT Q4_0 at 131072 context, 2 slots, f16 KV uses 9978 MiB; bge-m3 Q8_0 868 MiB; the formula gives 9661 MiB, so the overhead O is 317 MiB (report 12).
- Auto-pick table (est.): 12 GB runs 12B 2x64k, 24 GB runs 26B-A4B 4x64k, 48 GB runs 31B Q4_K_M 4x64k (report 12). R32 makes the formula decide every size above 12 GB.
- nvidia-container-toolkit installs from NVIDIA's online package repositories, so an offline host needs it bundled or pre-installed (reports 04, 12; D-22).

## 7. Fallback policies in comparable software (input to R45)

- nginx: `backup` servers take traffic when primaries are unavailable; unavailable after `max_fails` (default 1) within `fail_timeout` (default 10 s). Source: https://nginx.org/en/docs/http/ngx_http_upstream_module.html (report 07).
- Envoy: priority levels shift traffic gradually, overprovisioning factor default 1.4. Source: https://www.envoyproxy.io/docs/envoy/latest/intro/arch_overview/upstream/load_balancing/priority (report 07).
- Cloudflare Load Balancing: Off-Failover follows pool order; Least Outstanding Requests weights busy pools down. Source: https://developers.cloudflare.com/load-balancing/understand-basics/traffic-steering/steering-policies/ (report 07).
- LiteLLM: default `simple-shuffle`; failures move to `order=2`, then 3; cooldown after `allowed_fails` for `cooldown_time` (default 5 s). Source: https://docs.litellm.ai/docs/routing (report 07).
- OpenRouter: `order`, `allow_fallbacks` (default true), `sort`. Source: https://openrouter.ai/docs/features/provider-routing (report 07).
- Portkey: ordered `fallback` targets, triggered on any non-2xx by default, narrowed by `on_status_codes`. Source: https://portkey.ai/docs/product/ai-gateway/fallbacks (report 07).
- Kong AI Proxy Advanced: priority tiered failover, `failover_criteria` such as `http_429`, a circuit breaker on `max_fails` and `fail_timeout`. Source: https://developer.konghq.com/plugins/ai-proxy-advanced/ (report 07).
- HAProxy `backup` and `first` behaviour was recalled, not fetched (report 07).
- Comparable pricing: ngrok free tier 3 online endpoints and 3 agents, Hobbyist $10 a month (https://ngrok.com/pricing); Tailscale Personal $0 for up to 6 users, Standard $8 and Premium $18 per user per month (https://tailscale.com/pricing) (report 07).

## 8. Open-source relay projects (input to R39)

- hostc: Apache-2.0, a Worker plus one Durable Object per tunnel with a hibernatable socket, SSE streaming, no auth, a new client replaces the old one. Source: https://github.com/akazwz/hostc (report 15). R39 borrows ideas from it and code only with its NOTICE; R44 deliberately refuses the replace-on-reconnect behaviour.
- volter-tunnel (Apache-2.0, per-account USD caps, revocable device tokens): https://github.com/volter-ai/volter-tunnel. traforo (package.json says MIT, no LICENSE file): https://github.com/remorses/traforo. wormhole (MIT, no streaming): https://github.com/MuhammadHananAsghar/wormhole (report 15).
- Also surveyed: https://github.com/nikuscs/wormhole, https://github.com/emadda/worker-tabserve-reverse-proxy, https://github.com/cometkim/dotunnel (work in progress), https://github.com/zhu327/workers-tunnel (a forward proxy, the wrong direction) (report 15).
- Cloudflare libraries: PartyServer in https://github.com/cloudflare/partykit (ISC), https://github.com/cloudflare/agents (MIT), https://github.com/cloudflare/containers (Apache-2.0, outbound interception); the blog post https://blog.cloudflare.com/do-it-again covers Durable Objects behind AI Gateway WebSockets (report 15).

## 9. Local measurements (RTX 3060 12 GB, Gemma 4 12B QAT, the simulator driving the real loop)

- Loop cost, 30 scenarios, today's product (c1) vs the target (c5): loop CPU per turn 250 ms vs 342 ms; model-wait share of turn wall time 99.7% vs 98.9%; about 21 ms CPU per model call plus 1.06 ms per output token; 3.1 model calls per turn; 0.033 vCPU per wall-second; RSS peak 352 MB vs 415 MB; input tokens per call 21,009 vs 5,861 (report 16).
- Cost per active chat-hour at fetched prices (est.): LIGHT $0.012-0.015 for the container plus about $0.0056 Durable Object duration; HEAVY $0.040-0.043 (report 16). The worst-case ceiling for the three production regions is about $843 a month for memory and disk, about $2,000 with CPU pegged (est., report 14).
- Tokens with the Gemma tokenizer: the 96 proxy tools cost 18,935 tokens, the proposed rewrites 12,875; description tokens fall from 4,499 to 2,373 (report 01).
- Prefill about 1,150 tok/s; any tool-list change once history exists forces a full re-prefill because of sliding-window attention (report 02).
- First-step benchmark, 193 questions, all tools vs retrieved top 12: Ministral 3 14B Q4_K_M 81.9% vs 83.4%, Gemma 4 12B Q4_0 74.1% vs 74.6%; retrieval puts the expected tool in the top 12 for 92% of tool questions. Gemma generates about 33 tokens/s; bge-m3 embeds a question in 10-20 ms; 40 requests took 127.5 s sequentially vs 150 s on 4 slots (compute-bound). Source: the discovery report (REPORT.md in the zip).
