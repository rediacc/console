---
title: Šablóna AGENTS.md pre AI asistentov
description: Šablóna na skopírovanie, ktorou nastavíte Claude Code, Cursor a ďalších AI asistentov na programovanie na prácu s infraštruktúrou Rediacc.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: sk
sourceHash: "de1d804c19fe0d7d"
---

AI asistenti na programovanie si vymýšľajú prepínače `rdc`, ktoré neexistujú, a bez opýtania nevedia priradiť názov repozitára k stroju. Krátky súbor s pokynmi rieši oboje. Vložte nasledujúci blok do súboru `CLAUDE.md`, `.cursorrules` alebo do súboru, ktorý váš nástroj číta.

## Šablóna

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

## Prispôsobenie

1. Nahraďte `<machine>` a `<repo>` skutočnými názvami.
2. Spustite `rdc repo list`, ktorý vypíše repozitáre s ich strojmi a GUID.
3. Spustite `rdc machine status <machine>` a overte, že je stroj dostupný.
4. Spustite `rdc --help-all` a pozrite si všetky príkazy.

## Kde ju ktorý nástroj číta

| Nástroj | Súbor |
|---|---|
| Claude Code | `CLAUDE.md` v koreňovom priečinku projektu |
| Cursor | `.cursorrules` v koreňovom priečinku projektu |
| Cline | Systémový prompt alebo pokyny k projektu |
| Windsurf | `.windsurfrules` v koreňovom priečinku projektu |

## Súvisiace

- [Návod na nastavenie Claude Code](/sk/docs/ai-agents-claude-code)
- [Referencia výstupu JSON](/sk/docs/ai-agents-json-output)
- [Bezpečnosť AI agentov a poistky](/sk/docs/ai-agents-safety)
