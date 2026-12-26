---
title: AGENTS.md-mall för AI-assistenter
description: Färdig mall för att konfigurera Claude Code, Cursor och andra AI-kodassistenter för arbete med Rediacc-infrastruktur.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: sv
sourceHash: "de1d804c19fe0d7d"
---

AI-kodassistenter hittar på `rdc`-flaggor som inte finns och kan inte koppla ett repositorynamn till en maskin utan att fråga. En kort instruktionsfil löser båda problemen. Klistra in blocket nedan i projektets `CLAUDE.md`, `.cursorrules` eller den fil som verktyget läser.

## Mall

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

## Anpassa

1. Byt ut `<machine>` och `<repo>` mot riktiga namn.
2. Kör `rdc repo list` för att lista repositoryn med deras maskiner och GUID.
3. Kör `rdc machine status <machine>` för att bekräfta att en maskin går att nå.
4. Kör `rdc --help-all` för att se alla kommandon.

## Var varje verktyg läser filen

| Verktyg | Fil |
|---|---|
| Claude Code | `CLAUDE.md` i projektroten |
| Cursor | `.cursorrules` i projektroten |
| Cline | Systemprompten eller projektinstruktionerna |
| Windsurf | `.windsurfrules` i projektroten |

## Relaterat

- [Konfigurationsguide för Claude Code](/sv/docs/ai-agents-claude-code)
- [Referens för JSON-utdata](/sv/docs/ai-agents-json-output)
- [Säkerhet för AI-agenter](/sv/docs/ai-agents-safety)
