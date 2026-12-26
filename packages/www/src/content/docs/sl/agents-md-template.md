---
title: Predloga AGENTS.md za pomočnike UI
description: Predloga za kopiranje, s katero nastavite Claude Code, Cursor in druge pomočnike UI za programiranje za delo z infrastrukturo Rediacc.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: sl
sourceHash: "de1d804c19fe0d7d"
---

Pomočniki UI za programiranje si izmišljujejo zastavice `rdc`, ki ne obstajajo, in imena repozitorija ne znajo povezati s strojem, ne da bi vprašali. Kratka datoteka z navodili reši oboje. Spodnji blok prilepite v projektno datoteko `CLAUDE.md`, `.cursorrules` ali v tisto datoteko, ki jo bere vaše orodje.

## Predloga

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

## Prilagoditev

1. Zamenjajte `<machine>` in `<repo>` s pravima imenoma.
2. Zaženite `rdc repo list`, da izpišete repozitorije z njihovimi stroji in GUID.
3. Zaženite `rdc machine status <machine>`, da preverite, ali je stroj dosegljiv.
4. Zaženite `rdc --help-all`, da vidite vse ukaze.

## Kje jo posamezno orodje prebere

| Orodje | Datoteka |
|---|---|
| Claude Code | `CLAUDE.md` v korenu projekta |
| Cursor | `.cursorrules` v korenu projekta |
| Cline | Sistemski poziv ali navodila projekta |
| Windsurf | `.windsurfrules` v korenu projekta |

## Povezane strani

- [Nastavitev Claude Code](/sl/docs/ai-agents-claude-code)
- [Referenca izhoda JSON](/sl/docs/ai-agents-json-output)
- [Varnost agentov UI](/sl/docs/ai-agents-safety)
