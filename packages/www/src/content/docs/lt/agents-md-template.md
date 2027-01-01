---
title: AGENTS.md šablonas DI asistentams
description: Paruoštas nukopijuoti šablonas, kaip sukonfigūruoti Claude Code, Cursor ir kitus DI programavimo asistentus darbui su Rediacc infrastruktūra.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: lt
sourceHash: "de1d804c19fe0d7d"
---

DI programavimo asistentai išgalvoja neegzistuojančias `rdc` parinktis ir be papildomo klausimo negali susieti saugyklos pavadinimo su įrenginiu. Abi problemas išsprendžia trumpas instrukcijų failas. Įklijuokite žemiau esantį bloką į projekto `CLAUDE.md`, `.cursorrules` ar kitą failą, kurį skaito įrankis.

## Šablonas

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

## Pritaikymas

1. Pakeiskite `<machine>` ir `<repo>` tikrais pavadinimais.
2. Įvykdykite `rdc repo list`, kad pamatytumėte saugyklas su jų įrenginiais ir GUID.
3. Įvykdykite `rdc machine status <machine>` ir įsitikinkite, kad įrenginys pasiekiamas.
4. Įvykdykite `rdc --help-all`, kad pamatytumėte visas komandas.

## Iš kur skaito kiekvienas įrankis

| Įrankis | Failas |
|---|---|
| Claude Code | `CLAUDE.md` projekto šakniniame kataloge |
| Cursor | `.cursorrules` projekto šakniniame kataloge |
| Cline | Sistemos užklausa arba projekto instrukcijos |
| Windsurf | `.windsurfrules` projekto šakniniame kataloge |

## Susiję puslapiai

- [Claude Code sąrankos vadovas](/lt/docs/ai-agents-claude-code)
- [JSON išvesties žinynas](/lt/docs/ai-agents-json-output)
- [DI agentų saugumas](/lt/docs/ai-agents-safety)
