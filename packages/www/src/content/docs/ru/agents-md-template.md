---
title: "Шаблон AGENTS.md для ИИ-ассистентов"
description: "Готовый шаблон для настройки Claude Code, Cursor и других ИИ-ассистентов для программирования на работу с инфраструктурой Rediacc."
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: ru
sourceHash: "de1d804c19fe0d7d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

ИИ-ассистенты для программирования выдумывают флаги `rdc`, которых не существует, и не могут сопоставить имя репозитория с машиной без вопроса. Короткий файл инструкций решает обе проблемы. Вставьте блок ниже в `CLAUDE.md` проекта, `.cursorrules` или в любой файл, который читает инструмент.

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

## Настройка под проект

1. Замените `<machine>` и `<repo>` настоящими именами.
2. Выполните `rdc repo list`, чтобы получить список репозиториев с их машинами и GUID.
3. Выполните `rdc machine status <machine>`, чтобы убедиться, что машина доступна.
4. Выполните `rdc --help-all`, чтобы увидеть все команды.

## Где каждый инструмент читает файл

| Инструмент | Файл |
|---|---|
| Claude Code | `CLAUDE.md` в корне проекта |
| Cursor | `.cursorrules` в корне проекта |
| Cline | Системный промпт или инструкции проекта |
| Windsurf | `.windsurfrules` в корне проекта |

## Связанные материалы

- [Настройка Claude Code](/ru/docs/ai-agents-claude-code)
- [Справочник по выводу JSON](/ru/docs/ai-agents-json-output)
- [Безопасность ИИ-агентов](/ru/docs/ai-agents-safety)
