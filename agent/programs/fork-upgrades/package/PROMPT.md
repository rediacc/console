# Planning prompt: fork-based experimental upgrades and fixes for what Rediacc runs

You are planning a feature program for Rediacc (repo /home/developer/console; read CLAUDE.md first and follow its planning conventions: agent/plans, agent/programs, /intake, QUEUE.md promotion, docs/agent-reference/plan-records.md). Phase: discovery then planning; no code changes.

## Why
Aikido Security (aikido.dev) became a fast-growing security company by scanning code and clouds and reporting problems (SCA, SAST, secrets, IaC, container CVEs, malware in packages, CSPM, runtime sensors, DAST and AI pentests, an in-app firewall, compliance evidence). Rediacc differs: it RUNS the customer's workloads (isolated repos with their own Docker daemon, near-instant BTRFS forks, immutable backups), so it can not only find a problem but rehearse and apply the fix safely. The operator's direction (2026-12-07): secure what Rediacc already runs; the core is fork-based, experimental upgrades and fixes; every capability works on-premise and air-gapped exactly like cloud (signed feeds and models in the offline bundle). Notes and the Aikido comparison: /home/developer/rag-probe/discovery/AIKIDO-NOTES.md.

## Read first (existing work to extend, not duplicate)
- .claude/commands/cve-patch.md: the ops runbook that patches vulnerable, exposed containers fork-first; the operator's model for this program.
- agent/plans/PLAN-ai-security-fixes-mobile.md: the planned automatic scanning (team babysitter running periodic checks, one automated team-visible chat per problem, unattended window), the curated advisory feed (OSV, CISA KEV), `rdc advisory check`, cases, and fix strategies S1-S8 (rehearse on a fork then apply, snapshot, fork-then-promote, blue-green, canary). Note: its AI fix flow is built but not wired (composeFixPrompt has no caller).
- agent/programs/small-model-ai/ (guardrails with AI-made recovery points, secret redaction, the local GPU scenario check, on-prem AI) and its 02-decisions.md rulings.
- The fork, backup, canary and replicate plans (grep agent/plans for fork, promote, canary).

## Scope to design
1. Automatic detection of what is outdated or vulnerable in each running repo (image versions, packages inside images, end-of-life bases), reusing the advisory feed and the babysitter's periodic checks.
2. Experimental upgrade on a fork: fork, upgrade (image tag, package, config), run health checks and the repo's own tests, compare (logs, ports, behaviour, data diff via repo diff), then promote, keep for review, or discard; scheduled and on demand; safe by default (no outside effects from the fork: egress and schedulers parked, as the fix strategies already say).
3. The same loop for security fixes (an advisory case's chosen strategy runs as a fork rehearsal first) and for plain maintenance upgrades.
4. Optional, decided with the operator: malware or package-firewall checks at upgrade time, exposed-service checks after an upgrade, compliance evidence from the upgrade history.
5. Surfaces: the AI chat and its automated chats, the CLI, and the web console; cost limits on Cloudflare executor time (see executor-cost rulings).

## How to work
Investigate with sub-agents (file:line evidence), verify claims against the code, check overlaps with live plans (extend, depend, supersede), ask the operator only what the code cannot settle (batched questions, recommended option first), then write one program folder with one plan per wave, register and promote per /intake. Every review round covers security and cost explicitly.
