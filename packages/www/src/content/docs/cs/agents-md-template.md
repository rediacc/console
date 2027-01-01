---
title: Šablona AGENTS.md pro AI asistenty
description: Šablona ke zkopírování pro nastavení Claude Code, Cursoru a dalších AI asistentů pro programování, aby pracovali s infrastrukturou Rediacc.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: cs
sourceHash: "de1d804c19fe0d7d"
---

AI asistenti pro programování si vymýšlejí přepínače `rdc`, které neexistují, a bez dotazu nedokážou přiřadit název repozitáře ke stroji. Obojí vyřeší krátký soubor s instrukcemi. Vložte blok níže do souboru `CLAUDE.md` nebo `.cursorrules` v projektu, případně do jiného souboru, který váš nástroj čte.

## Šablona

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

## Přizpůsobení

1. Nahraďte `<machine>` a `<repo>` skutečnými názvy.
2. Spusťte `rdc repo list`, který vypíše repozitáře s jejich stroji a GUID.
3. Spusťte `rdc machine status <machine>` a ověřte, že je stroj dostupný.
4. Spusťte `rdc --help-all` a zobrazte všechny příkazy.

## Kde ho který nástroj čte

| Nástroj | Soubor |
|---|---|
| Claude Code | `CLAUDE.md` v kořenovém adresáři projektu |
| Cursor | `.cursorrules` v kořenovém adresáři projektu |
| Cline | Systémový prompt nebo instrukce projektu |
| Windsurf | `.windsurfrules` v kořenovém adresáři projektu |

## Související

- [Průvodce nastavením Claude Code](/cs/docs/ai-agents-claude-code)
- [Referenční popis výstupu JSON](/cs/docs/ai-agents-json-output)
- [Bezpečnost AI agentů](/cs/docs/ai-agents-safety)
