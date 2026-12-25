---
title: "Делта push и pull"
description: "Прехвърляйте само променените блокове на хранилище между машини с помощта на неизменяема основа, налична в двата края."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: bg
sourceHash: "d8c930220364651e"
---

# Делта push и pull

Когато една и съща неизменяема основа съществува на две машини, `rdc repo push` и `rdc repo pull` прехвърлят само променените блокове вместо целия криптиран образ. Хранилище от 1 GB с няколко променени блока се прехвърля като мегабайти.

## Автоматична делта

В обичайния случай не е нужен флаг. След пълно изпращане CLI запазва изпратения образ като неизменяема основа на двете машини и го записва. Следващото изпращане на това хранилище пренася само делтата.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```
Повторно пълно изпращане на съществуващо разклонение изисква `--force`, защото то заменя целия образ.

## Задаване на основа

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```
- `--delta-base <guid>` посочва неизменяем къмит, който съществува на двете машини. Той трябва да е еднакъв в двата края, което къмит или разклонение с `--immutable` гарантират.
- `--strategy <auto|physical|shared>` определя как се откриват променените блокове. `auto` е правилният избор в почти всички случаи.
- `pull --force` презаписва съществуващо локално хранилище.

## Ограничения

- Делта прехвърлянето работи само между машини. При изпращане към обектно място за съхранение в облака винаги се изпраща целият образ.
- Основата трябва да е налична и еднаква байт по байт на двете машини.

Вижте [урока за делта прехвърляне](/bg/docs/tutorial-delta-transfer) за пълен пример.

## Свързани теми

- [Разклоняване в стил Git](/bg/docs/repo-branching)
- [Преместване на хранилище](/bg/docs/repositories-migrate)
