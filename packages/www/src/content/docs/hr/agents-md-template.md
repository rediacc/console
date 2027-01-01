---
title: "Predložak AGENTS.md za AI asistente"
description: "Predložak za kopiranje kojim se Claude Code, Cursor i drugi AI asistenti za programiranje podešavaju za rad s Rediacc infrastrukturom."
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: hr
sourceHash: "de1d804c19fe0d7d"
---

AI asistenti za programiranje izmišljaju `rdc` zastavice koje ne postoje i ne mogu bez pitanja povezati naziv repozitorija sa strojem. Kratka datoteka s uputama rješava oboje. Zalijepite donji blok u datoteku projekta `CLAUDE.md`, `.cursorrules` ili drugu datoteku koju vaš alat čita.

## Predložak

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

## Prilagodba

1. Zamijenite `<machine>` i `<repo>` stvarnim nazivima.
2. Pokrenite `rdc repo list` za popis repozitorija s njihovim strojevima i GUID-ovima.
3. Pokrenite `rdc machine status <machine>` kako biste potvrdili da je stroj dostupan.
4. Pokrenite `rdc --help-all` za prikaz svih naredbi.

## Gdje ga koji alat čita

| Alat | Datoteka |
|---|---|
| Claude Code | `CLAUDE.md` u korijenu projekta |
| Cursor | `.cursorrules` u korijenu projekta |
| Cline | Sistemski upit ili upute projekta |
| Windsurf | `.windsurfrules` u korijenu projekta |

## Povezano

- [Vodič za postavljanje alata Claude Code](/hr/docs/ai-agents-claude-code)
- [Referenca za JSON izlaz](/hr/docs/ai-agents-json-output)
- [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety)
