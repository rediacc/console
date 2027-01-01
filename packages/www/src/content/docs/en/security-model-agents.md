---
title: "Security Model: Agents and Policy"
description: "What an agent grant and a remote MCP URL can reach, how long they last, and how the organization and team policy limit them."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: en
---

# Security model: agents and policy

An AI agent connects to Rediacc through a remote MCP URL. This page states what that URL can reach and which policy limits it. The wider model is in [Security model](/en/docs/security-model).

## Agents and remote MCP

![Remote MCP flow](/img/security-remote-mcp-flow.svg)

An agent grant is the key holder behind a remote MCP URL. It opens one config, or only the machines and repositories that the grant names. A grant that names machines and no repositories reaches the repositories that live on those machines. It never carries the organization key. An agent reads at most what its person reads. The hosted command service can keep the opened parts in its working memory between calls until the grant ends ([details](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Lifetime.** A URL lives 7 days by default and 30 days at most, then expires or is revoked. A client holding an expired grant is sent to authorize again.
- **Scope.** A grant reaches one config in one region (eu, us or asia). A URL presented to another region is refused, with the right region named, and never forwarded. On-premise installs are a single region.
- **Approval.** An agent acts only where a human opt-in and the policy ceiling both allow it. Some steps wait for a person's approval, and other steps can run without a question.
- **Limits.** An agent cannot edit policy, read secret values or widen its own grant.
- **Blast radius.** The URL alone opens nothing. A leaked credential acts as that user on its one config until the grant expires or is revoked. Revoke it from the account portal.

Tool output reaches the model provider the user connects, which Rediacc does not choose. See [AI agent safety](/en/docs/ai-agents-safety).

### On-premise

On-premise installs have no hosted component in the path. Host access replaces the hosted-service boundary, and tool calls run on the customer's own command service.

## Policy

![Policy ceiling](/img/security-policy-ceiling.svg)

An agent acts only where the human opt-in and the intersected organization and team policy both allow it.

The policy is a separate sealed record. The server cannot read it, and a replayed or swapped record fails its integrity check.

- **Who writes it.** Only an organization owner or admin writes the organization policy. A team admin, owner or admin writes that team's policy.
- **How.** A write needs 2FA, an elevated session and an approval.
- **Who reads it.** Every member and every command service serving them.
- **Locks.** A setting the organization locks is ignored in a team policy.
- **No policy.** A config with no policy record uses a default by role: owners and admins may act, members may not. Through the command service, even an owner or admin changes an original app only with a passkey for that one step. It is asked for in the web console, on the assistant's card too, and `rdc --proxy` prints a link to the approve page. A connected AI changes no original.

## Related

- [Security model](/en/docs/security-model)
- [AI agent safety](/en/docs/ai-agents-safety)
- [Security model: console and browser](/en/docs/security-model-console)
