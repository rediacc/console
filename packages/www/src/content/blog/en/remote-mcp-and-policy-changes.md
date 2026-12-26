---
title: "Remote MCP: An Agent That Can Read Only What Its Person Can Read"
description: "Give an AI agent a URL instead of a terminal, and it acts with the same rights as the person who created it: one config, one region, short-lived tokens."
author: Rediacc
publishedDate: 2026-11-25
updatedDate: 2026-12-17
category: announcement
tags:
  - mcp
  - ai-agents
  - security
  - policy
featured: false
language: en
audience: "Teams that want an AI agent to operate their servers without handing it a shell or a master credential"
readerProblem: "An agent connected to infrastructure usually inherits far more access than the task needs, and a leaked agent credential can open everything."
benefit: "An agent reaches one config, with its creator's rights and no more, and the access ends on its own."
proofSource:
  - packages/www/src/content/docs/en/ai-agents-mcp-remote.md
  - packages/www/src/content/docs/en/ai-agents-safety.md
  - packages/www/src/content/docs/en/security-model.md
---

> **TL;DR.** For teams that want an AI agent to work on their servers, the worry is simple: once connected, what can the agent see and change? With remote MCP the agent gets a URL that reaches one config, acts with the rights of the person who created it, and holds tokens that last at most 1 hour.
>
> - One grant reaches **one config** in **one region**.
> - Access tokens last **1 hour** at most, refresh tokens **30 days** at most, and neither outlives the grant.
> - A grant URL lives **7 days** by default and **30 days** at most.

## The problem

An AI agent that operates infrastructure needs some credential. The usual choices are poor: a shell account on a server, or an API token scoped far wider than the task. Either way the agent can read what its operator never meant to share, and a copied credential keeps working until someone notices.

The question a security lead asks is not how the agent connects. It is what the agent can reach once it has connected, and what a leak costs.

## What changes

The agent connects to a URL instead of a machine. MCP (Model Context Protocol, the standard way AI clients call tools) carries the requests, and tool calls run on the organization's executor, not on a laptop.

- **The agent is judged as its person.** The organization policy, narrowed by the team policy, sets the ceiling. The agent acts only where that ceiling and a human opt-in both allow it. It cannot edit policy, read secret values or widen its own grant.
- **The reach is one config.** A user with three configs creates three grants. A call that names another config is refused before anything runs.
- **The reach is one region.** A grant lives in the region that created it. A request that reaches another region is answered with the correct URL and is not forwarded.
- **Access ends on schedule.** Tokens expire with the grant, a revoked grant stops at the next token refresh, and presenting a refresh token twice revokes the grant.

How the grant protects the config's keys is described in the [security model](/en/docs/security-model).

## What it looks like

1. Create a grant for one config in the account portal. Choose an expiry, read-only or not, the allowed tools, and the machine and repository name patterns.
2. Paste the grant URL into the MCP client.
3. Interactive clients such as claude.ai sign in with OAuth. Headless agents use the grant's bearer token.

The local server, `rdc mcp serve`, stays available for an agent that runs next to the CLI. It works with the access of the machine it runs on, inside the same policy ceiling.

When a grant expires or a key is rotated, the agent's calls fail with a clear error and a link to authorize again, so a stale agent stops instead of half-working.

## Proof

These limits are enforced by the service and documented in the [remote MCP reference](/en/docs/ai-agents-mcp-remote):

| Limit | Value |
|---|---|
| Configs per grant | 1 |
| Regions per grant | 1 |
| Access token lifetime | 1 hour or the time left on the grant, whichever is shorter |
| Refresh token lifetime | 30 days or the time left on the grant, whichever is shorter |
| Grant lifetime | 7 days by default, 30 days at most |
| Rate | 60 calls per minute, 5 in flight, per grant |

## Limits

- **A leaked credential acts as its person.** The URL alone opens nothing. Until the grant expires or is revoked, a leaked credential can do what its creator could do on that one config. It opens no other config of the organization and nothing outside the executor of its region.
- **Tool output reaches the model provider.** Whatever the agent reads goes to the AI provider the user connects. Rediacc does not choose that provider.
- **Policy saved before this release is refused.** An owner or admin writes it again. Config writes made through the hosted executor are checked against the policy ceiling before they are saved.
- **Local agents keep the same ceiling.** `rdc config edit` is refused for every local agent, and no environment variable opens it. A person runs it at a terminal. Single fields can still be changed with `rdc config field set`, a secret one only with its current value.

## Next step

The setup takes a few minutes and starts at [MCP Server Setup](/en/docs/ai-agents-mcp).
