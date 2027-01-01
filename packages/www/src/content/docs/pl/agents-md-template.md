---
title: Szablon AGENTS.md dla asystentów AI
description: Gotowy do skopiowania szablon konfiguracji Claude Code, Cursor i innych asystentów programowania AI do pracy z infrastrukturą Rediacc.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: pl
sourceHash: "de1d804c19fe0d7d"
---

Asystenci programowania AI wymyślają opcje `rdc`, które nie istnieją, i nie potrafią bez pytania przypisać nazwy repozytorium do maszyny. Krótki plik z instrukcjami rozwiązuje oba problemy. Wklej poniższy blok do pliku `CLAUDE.md` w projekcie, do `.cursorrules` albo do innego pliku, który czyta twoje narzędzie.

## Szablon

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

## Dostosuj

1. Zastąp `<machine>` i `<repo>` prawdziwymi nazwami.
2. Uruchom `rdc repo list`, aby wyświetlić repozytoria z ich maszynami i identyfikatorami GUID.
3. Uruchom `rdc machine status <machine>`, aby potwierdzić, że maszyna jest osiągalna.
4. Uruchom `rdc --help-all`, aby zobaczyć wszystkie polecenia.

## Skąd poszczególne narzędzia czytają ten plik

| Narzędzie | Plik |
|---|---|
| Claude Code | `CLAUDE.md` w katalogu głównym projektu |
| Cursor | `.cursorrules` w katalogu głównym projektu |
| Cline | Prompt systemowy lub instrukcje projektu |
| Windsurf | `.windsurfrules` w katalogu głównym projektu |

## Powiązane

- [Konfiguracja Claude Code](/pl/docs/ai-agents-claude-code)
- [Dokumentacja wyjścia JSON](/pl/docs/ai-agents-json-output)
- [Bezpieczeństwo agentów AI](/pl/docs/ai-agents-safety)
