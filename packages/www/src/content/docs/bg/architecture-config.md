---
title: "Структура на конфигурацията"
description: "Конфигурационният файл на CLI, какво съдържа всеки раздел и как да го редактирате безопасно"
category: Concepts
tags:
  - cli
subcategory: architecture
order: 0.2
language: bg
sourceHash: "498de775a1d24bed"
---

# Структура на конфигурацията

Всяка конфигурация е един JSON файл в `~/.config/rediacc/`. Файлът по подразбиране е `rediacc.json`, а именуваната конфигурация използва името си като име на файла (`production.json`). Полетата са групирани по предназначение, а полето `schemaVersion` на най-горно ниво (в момента `3`) позволява на CLI да отхвърля файлове, които не разбира.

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

## Раздели

| Раздел | Съдържание |
|---|---|
| `id`, `version` | Постоянен UUID и брояч, който расте при всяка промяна и служи за откриване на едновременни редакции в склада за конфигурации |
| `defaults` | Нечувствителни стойности по подразбиране като `machine`, `language` и `universalUser` |
| `credentials` | Двойката SSH ключове и познатите хостове, както и DNS API токенът |
| `resources.machines` | Данни за SSH връзка за всяка машина |
| `resources.repositories` | GUID на всяко хранилище и ключът за диска му |
| `resources.backupStrategies` | График, режим, срок на съхранение и дестинации |
| `infra` | Настройки за сертификати и DNS |
| `encryption.mode` | `plaintext` (по подразбиране) или `master-password` |
| `remote` | Има го само когато конфигурацията се синхронизира с [криптирания склад за конфигурации](/bg/docs/config-storage) |

При `master-password` всяка тайна се криптира поотделно и подкана се появява само когато команда чете тайна, така че `rdc machine list` никога не пита.

## Безопасно редактиране

Предпочитайте CLI пред текстов редактор.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
printf '%s' "$OLD" | rdc config field unset --pointer /credentials/cfDnsApiToken --current -
printf '%s' "$NEW" | rdc config field set --pointer /credentials/cfDnsApiToken --current null --new -
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` променя една стойност. Чувствителните полета изискват `--current`, с което доказвате, че знаете старата стойност.
- Тайна никога не се пише в командния ред. `-` я чете от stdin, така че тя не попада в историята на обвивката и в списъка с процеси. Едно извикване чете една стойност, затова `config field unset` първо премахва старата, а след това `--current null` казва, че такава няма. Стойност, която не е тайна, например порт, може да остане в командата.
- `config edit` отваря редактор с маскирани стойности за хора. `--dump` извежда копие само за четене, което е безопасно за скриптове и агенти.
- `config audit` изброява всяка промяна, отказ и показване.

Файлът съдържа SSH ключове, ключове за диска и токени, затова се записва с права `0600`. Никога не го споделяйте и не го добавяйте в къмит. Чувствителните полета са [маскирани по подразбиране](/bg/docs/ai-agents-safety) и се показват в явен вид само с `--reveal` в интерактивен терминал.

## Синхронизирани конфигурации

Синхронизираната конфигурация изпраща само криптирано съдържание, а сървърът отказва запис, който се опитва да промени чувствителна стойност, без да докаже старата, или който премахва защитено поле. Вижте [Сигурност на съхранението на конфигурации](/bg/docs/config-storage-security) и [Модел на сигурност](/bg/docs/security-model).

## Свързани теми

- [Архитектура](/bg/docs/architecture)
- [Съхранение на конфигурации](/bg/docs/config-storage)
- [Свързване и синхронизиране](/bg/docs/config-storage-sync)
