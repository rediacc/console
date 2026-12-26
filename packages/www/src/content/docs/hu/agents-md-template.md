---
title: AGENTS.md sablon AI-asszisztensekhez
description: Másolható sablon a Claude Code, a Cursor és más AI-kódolóasszisztensek beállításához, hogy a Rediacc infrastruktúrájával dolgozhassanak.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: hu
sourceHash: "de1d804c19fe0d7d"
---

Az AI-kódolóasszisztensek nem létező `rdc` kapcsolókat találnak ki, és kérdés nélkül nem tudják egy adattár nevét géphez rendelni. Egy rövid utasításfájl mindkettőt megoldja. Illessze be az alábbi blokkot a projekt `CLAUDE.md` vagy `.cursorrules` fájljába, illetve abba a fájlba, amelyet az eszköz beolvas.

## Sablon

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

## Testreszabás

1. Cserélje le a `<machine>` és a `<repo>` helyőrzőt valódi nevekre.
2. Az `rdc repo list` paranccsal listázza ki az adattárakat a gépeikkel és GUID-jaikkal.
3. Az `rdc machine status <machine>` paranccsal győződjön meg arról, hogy a gép elérhető.
4. Az `rdc --help-all` paranccsal megtekintheti az összes parancsot.

## Melyik eszköz hol olvassa

| Eszköz | Fájl |
|---|---|
| Claude Code | `CLAUDE.md` a projekt gyökerében |
| Cursor | `.cursorrules` a projekt gyökerében |
| Cline | Rendszerprompt vagy projektutasítások |
| Windsurf | `.windsurfrules` a projekt gyökerében |

## Kapcsolódó oldalak

- [A Claude Code beállítása](/hu/docs/ai-agents-claude-code)
- [JSON-kimenet referencia](/hu/docs/ai-agents-json-output)
- [AI-ügynökök biztonsága és védőkorlátai](/hu/docs/ai-agents-safety)
