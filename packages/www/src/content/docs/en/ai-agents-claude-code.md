---
title: Claude Code Setup Guide
description: Step-by-step guide to configuring Claude Code for autonomous Rediacc infrastructure management.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: en
---

Claude Code works with Rediacc through the `rdc` CLI. A project file gives it the commands and rules once, and the CLI recognizes Claude Code as an agent and applies the [agent guardrails](/en/docs/ai-agents-safety): sensitive changes need `--current`, `rdc config edit` is refused, and grand repositories stay closed unless a human opts in.

## Set up

1. Install the CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Copy the [AGENTS.md template](/en/docs/agents-md-template) to the project root as `CLAUDE.md`.
3. Start Claude Code in the project directory. It reads `CLAUDE.md` on startup and keeps it as context.

A minimal `CLAUDE.md` needs the common operations and three rules:

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## Pre-authorize read-only commands

Claude Code asks permission before running `rdc`. To skip the prompt for read-only checks, allow these patterns in the Claude Code settings:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Leave `rdc repo up` and `rdc repo delete` unlisted so that Claude Code asks every time.

## Example tasks

Check a machine: ask for the status of `prod-1`. Claude Code runs `rdc machine status prod-1 -o json` and reads the machine, repositories, containers and services.

Deploy a repository:

1. Ask to deploy `mail` to `prod-1`.
2. Claude Code previews with `rdc repo up mail@prod-1 --dry-run -o json`.
3. After approval it runs `rdc repo up mail@prod-1 --yes`.

Diagnose an unhealthy container:

1. Claude Code lists container states with `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. It reads recent logs with `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Sync files: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` previews, and the same command without `--dry-run` transfers.

## Tips

- Claude Code runs without a terminal, so output is JSON already and `-o json` is optional.
- `rdc --help-all` lets Claude Code discover every command.
- `--fields` keeps context usage low when only some keys matter.
- When a precondition fails, Claude Code relays the command in the error's `next.options[].run` field to the user.

## Related

- [AI Agent Safety](/en/docs/ai-agents-safety)
- [MCP server setup](/en/docs/ai-agents-mcp)
- [JSON output reference](/en/docs/ai-agents-json-output)
