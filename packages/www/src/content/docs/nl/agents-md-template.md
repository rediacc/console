---
title: AGENTS.md-sjabloon voor AI-assistenten
description: Sjabloon om te kopiëren en te plakken waarmee u Claude Code, Cursor en andere AI-codeerassistenten instelt voor Rediacc-infrastructuur.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: nl
sourceHash: "de1d804c19fe0d7d"
---

AI-codeerassistenten verzinnen `rdc`-opties die niet bestaan en kunnen een repositorynaam niet aan een machine koppelen zonder ernaar te vragen. Een kort instructiebestand lost beide problemen op. Plak het onderstaande blok in de `CLAUDE.md`, de `.cursorrules` of een ander bestand van het project dat de tool leest.

## Sjabloon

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

## Aanpassen

1. Vervang `<machine>` en `<repo>` door echte namen.
2. Voer `rdc repo list` uit om de repository's met hun machines en GUID's op te sommen.
3. Voer `rdc machine status <machine>` uit om te controleren of een machine bereikbaar is.
4. Voer `rdc --help-all` uit om alle opdrachten te zien.

## Waar elke tool het leest

| Tool | Bestand |
|---|---|
| Claude Code | `CLAUDE.md` in de hoofdmap van het project |
| Cursor | `.cursorrules` in de hoofdmap van het project |
| Cline | Systeemprompt of projectinstructies |
| Windsurf | `.windsurfrules` in de hoofdmap van het project |

## Gerelateerd

- [Claude Code instellen](/nl/docs/ai-agents-claude-code)
- [Referentie voor JSON-uitvoer](/nl/docs/ai-agents-json-output)
- [Veiligheid van AI-agents](/nl/docs/ai-agents-safety)
