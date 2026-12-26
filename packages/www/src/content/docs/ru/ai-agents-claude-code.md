---
title: "Руководство по настройке Claude Code"
description: "Пошаговая настройка Claude Code для автономного управления инфраструктурой Rediacc."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: ru
sourceHash: "3202010b720b586d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Claude Code работает с Rediacc через CLI `rdc`. Файл проекта один раз сообщает ему команды и правила, а CLI распознаёт Claude Code как агента и применяет [защитные ограничения для агентов](/ru/docs/ai-agents-safety): для чувствительных изменений нужен `--current`, `rdc config edit` отклоняется, а grand-репозитории остаются закрытыми, пока человек не даст согласие.

## Настройка

1. Установите CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Скопируйте [шаблон AGENTS.md](/ru/docs/agents-md-template) в корень проекта под именем `CLAUDE.md`.
3. Запустите Claude Code в каталоге проекта. При старте он читает `CLAUDE.md` и держит его в контексте.

Минимальному `CLAUDE.md` нужны основные операции и три правила:

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## Предварительное разрешение команд только для чтения

Перед запуском `rdc` Claude Code спрашивает разрешение. Чтобы не получать запрос для проверок только для чтения, разрешите эти шаблоны в настройках Claude Code:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Не добавляйте в список `rdc repo up` и `rdc repo delete`, чтобы Claude Code каждый раз спрашивал.

## Примеры задач

Проверка машины: попросите показать статус `prod-1`. Claude Code выполнит `rdc machine status prod-1 -o json` и прочитает машину, репозитории, контейнеры и сервисы.

Развёртывание репозитория:

1. Попросите развернуть `mail` на `prod-1`.
2. Claude Code покажет предварительный результат через `rdc repo up mail@prod-1 --dry-run -o json`.
3. После одобрения он выполнит `rdc repo up mail@prod-1 --yes`.

Диагностика неисправного контейнера:

1. Claude Code выводит состояния контейнеров через `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Он читает свежие журналы через `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Синхронизация файлов: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` показывает результат заранее, а та же команда без `--dry-run` выполняет передачу.

## Советы

- Claude Code работает без терминала, поэтому вывод уже в формате JSON, а `-o json` необязателен.
- `rdc --help-all` позволяет Claude Code узнать каждую команду.
- `--fields` экономит контекст, когда нужны только некоторые ключи.
- Если предусловие не выполнено, Claude Code передаёт пользователю команду из поля `next.options[].run` ошибки.

## Связанные материалы

- [Безопасность ИИ-агентов](/ru/docs/ai-agents-safety)
- [Настройка сервера MCP](/ru/docs/ai-agents-mcp)
- [Справочник по выводу JSON](/ru/docs/ai-agents-json-output)
