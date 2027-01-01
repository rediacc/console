---
title: AGENTS.md-skabelon til AI-assistenter
description: Skabelon til at kopiere ind, så Claude Code, Cursor og andre AI-kodeassistenter kan arbejde med Rediacc-infrastruktur.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: da
sourceHash: "de1d804c19fe0d7d"
---

AI-kodeassistenter opfinder `rdc`-flag, der ikke findes, og kan ikke koble navnet på et repository til en maskine uden at spørge. En kort instruktionsfil løser begge dele. Indsæt blokken nedenfor i projektets `CLAUDE.md`, `.cursorrules` eller den fil, værktøjet læser.

## Skabelon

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

## Tilpas

1. Erstat `<machine>` og `<repo>` med rigtige navne.
2. Kør `rdc repo list` for at se repositories med deres maskiner og GUID'er.
3. Kør `rdc machine status <machine>` for at bekræfte, at en maskine kan nås.
4. Kør `rdc --help-all` for at se alle kommandoer.

## Her læser hvert værktøj den

| Værktøj | Fil |
|---|---|
| Claude Code | `CLAUDE.md` i projektets rod |
| Cursor | `.cursorrules` i projektets rod |
| Cline | Systemprompt eller projektinstruktioner |
| Windsurf | `.windsurfrules` i projektets rod |

## Relateret

- [Opsætning af Claude Code](/da/docs/ai-agents-claude-code)
- [Reference for JSON-output](/da/docs/ai-agents-json-output)
- [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety)
