---
title: "Справочник по выводу JSON"
description: "Справочник по конверту JSON-вывода rdc, полям ошибок, подсказкам следующих действий и выводу dry-run."
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: ru
sourceHash: "baed6a002b65c46c"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

Любая команда `rdc` может вывести результат в виде одного JSON-конверта, поэтому скрипт или ИИ-агент разбирает фиксированную структуру, а не текст. Вывод переключается на JSON сам, когда `rdc` запускается без терминала (в конвейере, в подоболочке или порождённый агентом). Добавьте `--output json` (или `-o json`), чтобы включить его принудительно.

## Конверт

```json
{
  "success": true,
  "command": "machine status",
  "data": { "name": "prod-1" },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 142 }
}
```

| Поле | Тип | Описание |
|-------|------|-------------|
| `success` | boolean | Завершилась ли команда |
| `command` | string | Полный путь команды, например `repo up` |
| `data` | object, array или null | Полезные данные при успехе, `null` при ошибке |
| `errors` | array или null | Объекты ошибок при сбое, `null` при успехе |
| `warnings` | string[] | Некритичные предупреждения |
| `metrics` | object | Метаданные выполнения, например `duration_ms` |

Чтобы сократить расход токенов, ограничьте данные выбранными ключами через `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Ошибки

Неудавшаяся команда возвращает `success: false`, `data: null` и один или несколько объектов ошибок.

| Поле | Тип | Описание |
|-------|------|-------------|
| `code` | string | Стабильный машиночитаемый код, например `NOT_FOUND` |
| `message` | string | Описание для человека |
| `retryable` | boolean | Может ли та же команда выполниться при повторе |
| `guidance` | string | Свободная подсказка (устаревшее; предпочитайте `next`) |
| `next` | object | Структурированная подсказка следующего действия, есть только у ошибок с определённым способом восстановления |

Повторять можно только `NETWORK_ERROR`, `RATE_LIMITED` и `API_ERROR`, а также `REDIACC_RATE_LIMITED` размещённого MCP-сервера через число секунд, указанное в его сообщении. Ошибки аутентификации, «не найдено» и неверных аргументов сначала требуют исправления.

### Коды вызовов инструментов MCP

Результат инструмента MCP несёт тот же код ошибки в `structuredContent.code`. Помимо кодов контракта CLI, слой MCP выдаёт пять собственных, а размещённый сервер добавляет `REDIACC_RATE_LIMITED`.

| Код | Значение |
|-----|----------|
| `REDIACC_GRANT_EXPIRED` | Срок действия разрешения истёк. В результате есть `reauthUrl` для получения нового. |
| `REDIACC_GRANT_REVOKED` | Разрешение отозвано в аккаунте. |
| `REDIACC_KEY_ROTATED` | Ключ конфигурации сменили после создания разрешения, поэтому его нужно авторизовать заново. |
| `POLICY_DENIED` | Явное согласие или потолок политики организации не позволяет использовать этот инструмент. |
| `NEEDS_CONFIRMATION` | Перед выполнением вызова нужно подтверждение пользователя. |
| `REDIACC_RATE_LIMITED` | Больше 60 вызовов в минуту или больше 5 одновременных для одного разрешения. В сообщении указано, сколько секунд подождать. |

Исполнитель, выполняющий команду с изменением конфигурации, может также ответить `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` или `AUDIT_UNAVAILABLE`, а на сессию, которую исполнитель потерял, он отвечает `EXECUTOR_SESSION_UNKNOWN`. См. [Прокси и исполнитель](/ru/docs/proxy-and-executor).

### Структурированные подсказки следующих действий

Для ошибок вроде `PRECONDITION_MISMATCH` поле `next` перечисляет точные команды, которые стоит предложить пользователю. Агент передаёт `next.options[].run` дословно и никогда не придумывает собственную команду.

```json
{
  "errors": [{
    "code": "PRECONDITION_MISMATCH",
    "message": "--current digest mismatch",
    "next": {
      "summary": "Provide the current value or acknowledge rotation.",
      "options": [
        { "description": "Look at the digest of the current value again, then retry with --current -, which reads the value from stdin",
          "run": "rdc repo secret get mail --key STRIPE_KEY" }
      ]
    }
  }]
}
```

`next.summary` это решение в одну строку, `next.options[]` содержит альтернативы, а у каждой есть `description` и команда `run`.

### Подсказка о сбое и обратная связь

После неудачной команды (любой ненулевой код выхода, кроме ошибки использования) `rdc` выводит в stderr `Unexpected? rdc feedback report --last`. В выводе JSON тот же указатель добавляется в `next.options[]`. Подсказки нет для ошибок использования и для неудавшихся команд `rdc feedback`. Установка `REDIACC_FEEDBACK_HINT=0` отключает её.

`rdc feedback report` выводит ровно то, что было бы отправлено. Ничего не отправляется, пока не передан `--yes` или человек не подтвердит.

## Dry run

Эти команды принимают `--dry-run` и сообщают, что произошло бы, с `"dryRun": true` в `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload` и `repo sync download`. Остальные команды, принимающие его, перечислены в `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Разбор конверта

```bash
status=$(rdc machine status prod-1 -o json | jq -r '.data.name')
```

```python
import subprocess, json

out = subprocess.run(["rdc", "machine", "status", "prod-1", "-o", "json"],
                     capture_output=True, text=True).stdout
envelope = json.loads(out)
if not envelope["success"]:
    error = envelope["errors"][0]
    print(error["message"], error["retryable"])
```

## Связанные материалы

- [Безопасность ИИ-агентов](/ru/docs/ai-agents-safety)
- [Шаблон AGENTS.md](/ru/docs/agents-md-template)
- [Настройка сервера MCP](/ru/docs/ai-agents-mcp)
- [Удалённый сервер MCP](/ru/docs/ai-agents-mcp-remote)
