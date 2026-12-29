---
title: AI Agent Safety & Guardrails
description: >-
  How Rediacc keeps AI coding assistants from leaking secrets, overwriting
  credentials or escalating privilege: one decision for every surface, an
  opt-in plus a policy ceiling, and a hash-chained audit log.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: en
---

When Claude Code, Cursor, Gemini CLI, Copilot CLI or a similar assistant drives `rdc`, the CLI detects it and applies a stricter ruleset than for a human at a keyboard. The guardrails hold even when the agent tries to talk its way out of them.

## What agents can and cannot do

- **Allowed:** reading config with secrets redacted (`config show`, `config field get`), and `config field set` where only public fields change, or where the correct `--current` comes with it.
- **Refused, with a human alternative:** any `--reveal` (use `--digest`), and `term connect <machine>` without a repository (fork a repository and connect to the fork).
- **Refused, no override:** `config edit` in any form, `config field rotate`, restoring the backup of a config, and `vault disable`. So is changing the policy, the account server, the link to the config store, the address of an AI provider, the source of a cloud provider module, or the path of the program that rdc installs on machines. A human does these at a terminal.
- **Refused without an opt-in:** changing a grand (production) repository, changing who may log in to a machine (`config access`, `machine access`), and cluster or datastore lifecycle operations.

Every refusal is written to the [audit log](/en/docs/ai-agents-safety-audit). Whole-document config edits have no agent path, because the config carries every repository's disk key.

## How agents are detected

The CLI treats a process as an agent when `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` or `COPILOT_CLI` is `1`, or `CURSOR_TRACE_ID` is set, in its own environment or, on Linux, in the environment of any parent process, so an agent that clears its own variables is still detected. Detection cannot be disabled, and remote MCP calls always count as agent calls.

## One decision: opt-in and policy ceiling

The CLI, both MCP servers, `rdc --proxy` and the web console share one decision, so they refuse and allow the same things. An agent acts only where both conditions hold.

1. **The policy ceiling.** The organization policy, narrowed by the team policy, decides which commands, machines and repositories a caller may use, and whether grand-repository changes and cluster operations are allowed at all. Without a policy record, owners and admins may act and members may not. Through the command service, a change to an original app then needs a person's passkey for that one step. No connected AI makes such a change, and no task that runs without a person does. Only owners and admins write the organization policy of a stored config, a team admin can also write the policy of that team, and a local config file can carry its own policy, which `rdc` lets only a person change ([Security model](/en/docs/security-model#policy)).
2. **The human opt-in.** Inside the ceiling, a human names the grand repository or cluster the agent may change.
   - **Local agents:** export `REDIACC_ALLOW_GRAND_REPO` (repository names, or `*`) or `REDIACC_ALLOW_CLUSTER_OPS` (cluster names, or `*`) in the terminal, then start the agent. A variable the agent sets mid-session does not count.
   - **Remote agents:** the opt-ins are part of the grant ([Remote MCP server](/en/docs/ai-agents-mcp-remote)).

An opt-in never widens the ceiling. Forks need no opt-in, and a repository the CLI cannot identify counts as grand.

The check is weaker on Windows than on Linux and macOS. If the CLI cannot verify an opt-in, it rejects it and says verification was unavailable; reinstalling `rdc` fixes that.

A destructive change to a grand repository, such as `repo delete`, still asks first: an MCP client shows a prompt, and on the CLI the human reruns the command with `--confirm-grand <repo>`.

Each refusal carries a stable error code such as `POLICY_DENIED`, `GRAND_REPO_DENIED` or `AGENT_OPT_IN_MISSING`, so a script branches on the code ([JSON output](/en/docs/ai-agents-json-output)).

## Limits of the behavioral model

The guardrails are behavioral, not cryptographic. An agent running as the same user as the config file can read and change the file directly, its local policy included. For cryptographic enforcement, use the [encrypted config store](/en/docs/config-storage), where the server refuses a write whose `--current` precondition does not match.

## What Rediacc does not isolate

The guardrails protect Rediacc's own resources, not third-party services whose credentials sit inside a repository. A fork copies the parent's disk, `.env` files included. See [Secrets, redaction and forks](/en/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Related

- [Secrets and redaction](/en/docs/ai-agents-safety-secrets)
- [Audit log](/en/docs/ai-agents-safety-audit)
- [MCP server setup](/en/docs/ai-agents-mcp)
- [Security model](/en/docs/security-model)
