---
title: AGENTS.md-Vorlage für KI-Assistenten
description: Kopierfertige Vorlage, um Claude Code, Cursor und andere KI-Coding-Assistenten für die Arbeit mit Rediacc-Infrastruktur einzurichten.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: de
sourceHash: "de1d804c19fe0d7d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

KI-Coding-Assistenten erfinden `rdc`-Flags, die es nicht gibt, und können einen Repository-Namen ohne Rückfrage nicht einer Maschine zuordnen. Eine kurze Anweisungsdatei behebt beides. Fügen Sie den folgenden Block in die `CLAUDE.md`, die `.cursorrules` oder die Datei des Projekts ein, die das Tool liest.

## Vorlage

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

## Anpassen

1. Ersetzen Sie `<machine>` und `<repo>` durch echte Namen.
2. Mit `rdc repo list` listen Sie Repositories mit ihren Maschinen und GUIDs auf.
3. Mit `rdc machine status <machine>` prüfen Sie, ob eine Maschine erreichbar ist.
4. Mit `rdc --help-all` sehen Sie jeden Befehl.

## Wo das jeweilige Tool die Datei liest

| Tool | Datei |
|---|---|
| Claude Code | `CLAUDE.md` im Projektstamm |
| Cursor | `.cursorrules` im Projektstamm |
| Cline | Systemprompt oder Projektanweisungen |
| Windsurf | `.windsurfrules` im Projektstamm |

## Verwandte Themen

- [Claude-Code-Einrichtung](/de/docs/ai-agents-claude-code)
- [JSON-Ausgabe-Referenz](/de/docs/ai-agents-json-output)
- [Sicherheit für KI-Agenten](/de/docs/ai-agents-safety)
