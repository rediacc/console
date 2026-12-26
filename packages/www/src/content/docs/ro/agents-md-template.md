---
title: Șablon AGENTS.md pentru asistenți AI
description: Șablon de copiat pentru a configura Claude Code, Cursor și alți asistenți AI de programare să lucreze cu infrastructura Rediacc.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: ro
sourceHash: "de1d804c19fe0d7d"
---

Asistenții AI de programare inventează opțiuni `rdc` care nu există și nu pot asocia numele unui depozit cu un sistem fără să întrebe. Un fișier scurt de instrucțiuni rezolvă ambele probleme. Lipiți blocul de mai jos în fișierul proiectului pe care îl citește instrumentul: `CLAUDE.md`, `.cursorrules` sau altul.

## Șablon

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

## Personalizare

1. Înlocuiți `<machine>` și `<repo>` cu numele reale.
2. Rulați `rdc repo list` pentru a vedea depozitele, cu sistemele și GUID-urile lor.
3. Rulați `rdc machine status <machine>` pentru a confirma că un sistem este accesibil.
4. Rulați `rdc --help-all` pentru a vedea toate comenzile.

## De unde îl citește fiecare instrument

| Instrument | Fișier |
|---|---|
| Claude Code | `CLAUDE.md` în rădăcina proiectului |
| Cursor | `.cursorrules` în rădăcina proiectului |
| Cline | Promptul de sistem sau instrucțiunile proiectului |
| Windsurf | `.windsurfrules` în rădăcina proiectului |

## Pagini conexe

- [Configurarea Claude Code](/ro/docs/ai-agents-claude-code)
- [Referința ieșirii JSON](/ro/docs/ai-agents-json-output)
- [Siguranța agenților AI](/ro/docs/ai-agents-safety)
