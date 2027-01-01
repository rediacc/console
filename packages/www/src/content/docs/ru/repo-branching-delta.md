---
title: "Дельта push и pull"
description: "Передача между машинами только изменённых блоков репозитория с использованием неизменяемой базы, присутствующей на обоих концах."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: ru
sourceHash: "d8c930220364651e"
sourceCommit: "b389db63c496da16f6b73e9c0f0b6bf3becb1395"
---

# Дельта push и pull

Когда одна и та же неизменяемая база есть на двух машинах, `rdc repo push` и `rdc repo pull` передают только изменённые блоки, а не весь зашифрованный образ. Репозиторий в 1 ГБ с несколькими изменёнными блоками передаётся за мегабайты.

## Автоматическая дельта

В обычном случае флаг не нужен. После полного push CLI сохраняет отправленный образ как неизменяемую базу на обеих машинах и записывает её. Следующий push этого репозитория отправляет только дельту.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Для полного повторного push существующего форка нужен `--force`, потому что он заменяет весь образ.

## Закрепление базы

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` называет неизменяемый коммит, существующий на обеих машинах. Он должен быть идентичен на обоих концах, что гарантируют коммит или форк с `--immutable`.
- `--strategy <auto|physical|shared>` управляет тем, как обнаруживаются изменённые блоки. В почти всех случаях подходит `auto`.
- `pull --force` перезаписывает существующий локальный репозиторий.

## Ограничения

- Дельта-передача работает только между машинами. Push в облачное объектное хранилище всегда отправляет образ целиком.
- База должна присутствовать на обеих машинах и совпадать побайтно.

Разобранный пример смотрите в [руководстве по дельта-передаче](/ru/docs/tutorial-delta-transfer).

## Связанные материалы

- [Ветвление в стиле git](/ru/docs/repo-branching)
- [Перенос репозитория](/ru/docs/repositories-migrate)
