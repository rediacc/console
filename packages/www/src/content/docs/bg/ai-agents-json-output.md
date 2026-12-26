---
title: Справочник за JSON изхода
description: Справочник за JSON обвивката на изхода на rdc, полетата за грешки, указанията за следващо действие и изхода при пробно изпълнение.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: bg
sourceHash: "baed6a002b65c46c"
---

Всяка команда `rdc` може да изведе резултата си като една JSON обвивка, така че скрипт или AI агент да обработва постоянна структура вместо текст. Изходът превключва автоматично към JSON, когато `rdc` работи без терминал (през конвейер, в подобвивка или стартиран от агент). Добавете `--output json` (или `-o json`), за да го наложите.

## Обвивка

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
| `success` | boolean | Дали командата е завършила |
| `command` | string | Пълен път на командата, например `repo up` |
| `data` | object, array или null | Данни при успех, `null` при грешка |
| `errors` | array или null | Обекти за грешки при неуспех, `null` при успех |
| `warnings` | string[] | Предупреждения, които не са фатални |
| `metrics` | object | Метаданни за изпълнението, например `duration_ms` |

За да намалите разхода на токени, ограничете данните до избрани ключове с `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Грешки

Неуспешна команда връща `success: false`, `data: null` и един или повече обекти за грешки.

| Поле | Тип | Описание |
|-------|------|-------------|
| `code` | string | Постоянен машинно четим код, например `NOT_FOUND` |
| `message` | string | Описание, четимо за човек |
| `retryable` | boolean | Дали същата команда може да успее при повторен опит |
| `guidance` | string | Указание в свободен текст (остаряло; предпочитайте `next`) |
| `next` | object | Структурирано указание за следващо действие, налично само за грешки с определен начин за възстановяване |

Повторен опит е възможен само при `NETWORK_ERROR`, `RATE_LIMITED` и `API_ERROR`, както и при `REDIACC_RATE_LIMITED` от хоствания MCP сървър, след изчакване на секундите, посочени в съобщението. Грешките за удостоверяване, за ненамерен обект и за невалиден аргумент първо трябва да се отстранят.

### Кодове от извиквания на MCP инструменти

Резултатът от MCP инструмент носи същия код на грешка в `structuredContent.code`. Освен кодовете, определени за CLI, MCP слоят подава пет собствени, а хостваният сървър добавя `REDIACC_RATE_LIMITED`.

| Код | Значение |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | Срокът на достъпа е изтекъл. Резултатът съдържа `reauthUrl` за нов. |
| `REDIACC_GRANT_REVOKED` | Достъпът е отменен в акаунта. |
| `REDIACC_KEY_ROTATED` | Ключът на конфигурацията е сменен след даването на достъпа, затова достъпът трябва да бъде упълномощен отново. |
| `POLICY_DENIED` | Изричното разрешаване или горната граница на политиката на организацията не позволяват този инструмент. |
| `NEEDS_CONFIRMATION` | Извикването изисква потвърждение от потребителя, преди да се изпълни. |
| `REDIACC_RATE_LIMITED` | Повече от 60 извиквания за една минута или повече от 5 едновременно за един достъп. Съобщението посочва колко секунди да се изчака. |

Изпълнител, който изпълнява команда, променяща конфигурацията, може да отговори и с `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` или `AUDIT_UNAVAILABLE`, а за сесия, която изпълнителят е изгубил, отговаря с `EXECUTOR_SESSION_UNKNOWN`. Вижте [Прокси и изпълнител](/bg/docs/proxy-and-executor).

### Структурирани указания за следващо действие

За грешки като `PRECONDITION_MISMATCH` полето `next` изброява точните команди, които да бъдат предложени на потребителя. Агентът предава `next.options[].run` дословно и никога не измисля собствена команда.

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

`next.summary` е решение на един ред, `next.options[]` съдържа вариантите, а всеки вариант има `description` и команда `run`.

### Указание при неуспех и обратна връзка

След неуспешна команда (всеки ненулев код за изход, освен при грешка в употребата) `rdc` извежда `Unexpected? rdc feedback report --last` в stderr. В JSON изхода същото указание се добавя към `next.options[]`. Указанието липсва при грешки в употребата и при неуспешни команди `rdc feedback`. Задаването на `REDIACC_FEEDBACK_HINT=0` го изключва.

`rdc feedback report` извежда точно това, което би било изпратено. Нищо не се изпраща, докато не бъде подадено `--yes` или човек не потвърди.

## Пробно изпълнение

Тези команди приемат `--dry-run` и съобщават какво би станало, с `"dryRun": true` в `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload` и `repo sync download`. Останалите команди, които го приемат, са посочени в `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Обработка на обвивката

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

## Свързани теми

- [Безопасност и защитни ограничения за AI агентите](/bg/docs/ai-agents-safety)
- [Шаблон AGENTS.md](/bg/docs/agents-md-template)
- [Настройка на MCP сървър](/bg/docs/ai-agents-mcp)
- [Отдалечен MCP сървър](/bg/docs/ai-agents-mcp-remote)
