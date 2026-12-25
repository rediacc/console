---
title: Шаблон AGENTS.md за AI асистенти
description: Готов за копиране шаблон за настройване на Claude Code, Cursor и други AI асистенти за програмиране за работа с инфраструктурата на Rediacc.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: bg
sourceHash: "de1d804c19fe0d7d"
---

AI асистентите за програмиране измислят несъществуващи флагове на `rdc` и не могат да свържат име на хранилище с машина, без да попитат. Кратък файл с инструкции решава и двата проблема. Поставете блока по-долу в `CLAUDE.md`, `.cursorrules` или във файла, който инструментът чете.

## Шаблон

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

## Адаптиране

1. Заменете `<machine>` и `<repo>` с действителните имена.
2. Изпълнете `rdc repo list`, за да изведете хранилищата с техните машини и GUID.
3. Изпълнете `rdc machine status <machine>`, за да се уверите, че машината е достъпна.
4. Изпълнете `rdc --help-all`, за да видите всички команди.

## Откъде го чете всеки инструмент

| Инструмент | Файл |
|---|---|
| Claude Code | `CLAUDE.md` в основната папка на проекта |
| Cursor | `.cursorrules` в основната папка на проекта |
| Cline | Системна инструкция или инструкции на проекта |
| Windsurf | `.windsurfrules` в основната папка на проекта |

## Свързани теми

- [Настройка на Claude Code](/bg/docs/ai-agents-claude-code)
- [Справочник за JSON изхода](/bg/docs/ai-agents-json-output)
- [Безопасност и защитни ограничения за AI агентите](/bg/docs/ai-agents-safety)
