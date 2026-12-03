---
title: AGENTS.md Template for AI Assistants
description: Copy-paste template for configuring Claude Code, Cursor, and other AI coding assistants to work with Rediacc infrastructure.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: en
---

AI coding assistants invent `rdc` flags that do not exist and cannot map a repository name to a machine without asking. A short instruction file fixes both. Paste the block below into the project's `CLAUDE.md`, `.cursorrules` or whichever file the tool reads.

## Template

```markdown
# Rediacc Infrastructure

Self-hosted platform. Each machine runs Docker-based repositories with encrypted, isolated environments.

## CLI Tool: rdc

Install: curl -fsSL https://www.rediacc.com/install.sh | bash

### Key Flags
- --output json (or -o json): machine-readable output
- --yes (or -y): skip confirmations
- --quiet (or -q): suppress informational output
- --fields name,status: limit output keys
- Output is JSON automatically when piped (no terminal)

### JSON Envelope
{"success": true, "command": "...", "data": ..., "errors": null, "warnings": [], "metrics": {"duration_ms": N}}
On error: success is false and errors holds {code, message, retryable, guidance}.
Relay errors[].next.options[].run to the user verbatim.

### Common Operations
rdc machine status <machine> -o json
rdc machine status <machine> --containers -o json
rdc machine health <machine> -o json
rdc repo up <repo>@<machine> --yes
rdc repo down <repo>@<machine> --yes
rdc term connect <repo>@<machine>
rdc term connect <machine> -c "command"
rdc repo sync upload <repo>@<machine> --local ./path
rdc repo sync download <repo>@<machine> --local ./path
rdc --help-all

### Rules
- Use --output json when parsing output
- Use --yes in automated workflows
- Use --dry-run before repo up, repo down and repo delete
- Never run rdc config edit; change one field with rdc config field set --current
- Change a grand (production) repository only when the human exported REDIACC_ALLOW_GRAND_REPO
```

## Customize

1. Replace `<machine>` and `<repo>` with real names.
2. Run `rdc repo list` to list repositories with their machines and GUIDs.
3. Run `rdc machine status <machine>` to confirm a machine is reachable.
4. Run `rdc --help-all` to see every command.

## Where each tool reads it

| Tool | File |
|---|---|
| Claude Code | `CLAUDE.md` in the project root |
| Cursor | `.cursorrules` in the project root |
| Cline | System prompt or project instructions |
| Windsurf | `.windsurfrules` in the project root |

## Related

- [Claude Code setup](/en/docs/ai-agents-claude-code)
- [JSON output reference](/en/docs/ai-agents-json-output)
- [AI Agent Safety](/en/docs/ai-agents-safety)
