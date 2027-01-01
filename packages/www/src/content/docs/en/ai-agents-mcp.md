---
title: MCP Server Setup
description: Connect AI agents to Rediacc infrastructure using the Model Context Protocol (MCP) server.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: en
---

The Model Context Protocol (MCP) lets an AI agent call `rdc` operations as tools instead of typing shell commands. Rediacc offers two MCP servers drawn from one tool registry: a local server that runs on the user's machine, and a remote server that serves one grant per agent.

| Server | Transport | Starts with | Tools |
|---|---|---|---|
| Local | stdio | `rdc mcp serve`, spawned by the agent | Every tool |
| Remote | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | All but the [local-only tools](/en/docs/ai-agents-mcp-tools#local-only-tools) |

The local server needs `rdc` installed and configured with at least one machine. The remote server needs a grant on a config.

## Local server

`rdc mcp serve` starts an MCP server over stdio. The agent spawns it as a subprocess, and each tool call runs the matching `rdc` command with the existing configuration and SSH keys. Nothing is kept between calls.

### Claude Code

1. Add the server to the project's `.mcp.json`:

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve"]
    }
  }
}
```

2. To use a named config, append `"--config", "production"` to `args`.
3. Restart Claude Code so it loads the server.

### Cursor

1. Open Settings, then MCP Servers, then Add Server.
2. Set the name to `rdc`, the command to `rdc mcp serve` and the transport to stdio.

### Options

| Option | Default | Description |
|--------|---------|-------------|
| `--config <name>` | Default config | Named config for every command |
| `--timeout <ms>` | `120000` | Command timeout in milliseconds |

A command that outlives its window returns a job handle. The agent follows it with `job_wait` and `job_logs` until the job finishes.

## Remote server

One MCP server runs per region. Each agent connects to the URL of one grant, which names a config, an expiry and a scope: a read-only flag, a tool allowlist, and machine and repository name patterns. Interactive clients such as claude.ai sign in with OAuth, and headless agents send an agent bearer token. Credentials, token lifetimes, regions and rate limits are in [Remote MCP server](/en/docs/ai-agents-mcp-remote).

## Tools

The [tool reference](/en/docs/ai-agents-mcp-tools) lists every tool with its description and whether it is destructive, plus example conversations.

When an agent connects, the server sends a short introduction: what an original and a fork are, what this connection may do, and what to do after a refusal. The `help` tool searches every `rdc` command and the English docs. It answers with the exact command line, the tool that runs it if there is one, and the docs page. Every connection has it, and it changes nothing.

Some AI apps load every tool of a server at once. For those, choose **Fill in the 20 essential tools** when creating the grant. Apps that look tools up when they need them work best with the full list.

A refused call says what is missing and, where a person can act, names the command or the page.

## Safety

Grand (original) repositories stay closed to an agent unless a human opts in before the agent starts, and only where the organization policy allows it. Forks need no opt-in.

1. Export the opt-in in the terminal before launching the agent that hosts the server:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Start the agent from that same terminal.

A variable set by the agent mid-session does not count. Per-repo secrets can be read as digests but never written through MCP: the agent relays the command from the error's `next.options[].run` field to the human. See [AI Agent Safety](/en/docs/ai-agents-safety) and [Repositories](/en/docs/repositories-secrets).

Text that an agent reads, such as a file or a log, can contain an order that someone else wrote. In a fork the agent can follow it without a person being asked, and a fork holds a copy of the original's data. For an agent that reads files from an untrusted source, use the remote server with a read-only grant. It refuses every change, and the agent cannot run a command of its own in a repository. It can start the repository's own health check.

## Related

- [AI Agent Safety](/en/docs/ai-agents-safety)
- [Claude Code setup](/en/docs/ai-agents-claude-code)
- [JSON output reference](/en/docs/ai-agents-json-output)
