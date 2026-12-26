---
title: "Структура конфигурации"
description: "Файл конфигурации CLI, что содержит каждый раздел и как безопасно его править"
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: ru
sourceHash: "498de775a1d24bed"
sourceCommit: "763ba7e1c8a4eadada2d986cd1965b48af26d62d"
---

# Структура конфигурации

Каждая конфигурация это один файл JSON в `~/.config/rediacc/`. По умолчанию это `rediacc.json`, а именованная конфигурация использует своё имя как имя файла (`production.json`). Поля сгруппированы по назначению, а `schemaVersion` верхнего уровня (сейчас `3`) позволяет CLI отклонять непонятные ему файлы.

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "..." } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## Разделы

| Раздел | Содержимое |
|---|---|
| `id`, `version` | Постоянный UUID и счётчик, растущий при каждом изменении, по которому обнаруживаются одновременные правки в хранилище конфигурации |
| `defaults` | Нечувствительные значения по умолчанию, например `machine`, `language` и `universalUser` |
| `credentials` | Пара ключей SSH и известные хосты, а также токен API DNS |
| `resources.machines` | Параметры SSH-подключения для каждой машины |
| `resources.repositories` | GUID и ключ диска каждого репозитория |
| `resources.backupStrategies` | Расписание, режим, хранение и назначения |
| `infra` | Настройки сертификатов и DNS |
| `encryption.mode` | `plaintext` (по умолчанию) или `master-password` |
| `remote` | Присутствует только когда конфигурация синхронизируется с [зашифрованным хранилищем конфигурации](/ru/docs/config-storage) |

При `master-password` каждый секрет шифруется отдельно, а запрос появляется только когда команда читает секрет, поэтому `rdc machine list` никогда ничего не спрашивает.

## Безопасное редактирование

Предпочитайте CLI текстовому редактору.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` меняет одно значение. Чувствительным полям нужен `--current`, доказывающий, что прежнее значение известно.
- Секрет никогда не указывается в командной строке. `-` читает его из stdin, и он не попадает в историю оболочки и список процессов. Один вызов читает одно значение, поэтому `config field unset` сначала удаляет старое, а `--current null` затем сообщает, что значения нет. Значение, не являющееся секретом, например порт, может оставаться в командной строке.
- `config edit` открывает редактор со скрытыми секретами для людей. `--dump` выводит копию только для чтения, безопасную для скриптов и агентов.
- `config audit` перечисляет каждое изменение, отказ и раскрытие.

Файл содержит ключи SSH, ключи дисков и токены, поэтому записывается с правами `0600`. Никогда не делитесь им и не коммитьте его. Чувствительные поля [по умолчанию скрыты](/ru/docs/ai-agents-safety) и показываются открытым текстом только с `--reveal` в интерактивном терминале.

## Синхронизируемые конфигурации

Синхронизируемая конфигурация отправляет только зашифрованное содержимое, а сервер отклоняет запись, которая пытается изменить чувствительное значение, не доказав прежнее, или удаляет защищённое поле. См. [Безопасность хранилища конфигурации](/ru/docs/config-storage-security) и [Модель безопасности](/ru/docs/security-model).

## Связанные материалы

- [Архитектура](/ru/docs/architecture)
- [Хранилище конфигурации](/ru/docs/config-storage)
- [Подключение и синхронизация](/ru/docs/config-storage-sync)
