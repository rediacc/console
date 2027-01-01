---
title: AGENTS.md veidne MI asistentiem
description: Kopēšanai gatava veidne, lai Claude Code, Cursor un citus MI programmēšanas asistentus sagatavotu darbam ar Rediacc infrastruktūru.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: lv
sourceHash: "de1d804c19fe0d7d"
---

MI programmēšanas asistenti izdomā neesošus `rdc` karodziņus un nevar bez jautāšanas noteikt, kurā ierīcē atrodas repozitorijs ar konkrētu nosaukumu. Īss instrukciju fails atrisina abas problēmas. Ielīmējiet tālāk doto bloku projekta `CLAUDE.md`, `.cursorrules` vai tajā failā, kuru rīks lasa.

## Veidne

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

## Pielāgošana

1. Aizstājiet `<machine>` un `<repo>` ar īstajiem nosaukumiem.
2. Izpildiet `rdc repo list`, lai redzētu repozitorijus ar to ierīcēm un GUID.
3. Izpildiet `rdc machine status <machine>`, lai pārliecinātos, ka ierīce ir sasniedzama.
4. Izpildiet `rdc --help-all`, lai redzētu visas komandas.

## Kur katrs rīks to lasa

| Rīks | Fails |
|---|---|
| Claude Code | `CLAUDE.md` projekta saknes mapē |
| Cursor | `.cursorrules` projekta saknes mapē |
| Cline | Sistēmas uzvedne vai projekta instrukcijas |
| Windsurf | `.windsurfrules` projekta saknes mapē |

## Saistītās lapas

- [Claude Code iestatīšana](/lv/docs/ai-agents-claude-code)
- [JSON izvades uzziņa](/lv/docs/ai-agents-json-output)
- [MI aģentu drošība](/lv/docs/ai-agents-safety)
