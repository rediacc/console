---
title: "CLI и серверный агент"
description: "Что работает на рабочей станции, что работает на сервере и почему для повседневной работы нужен только rdc."
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: ru
sourceHash: "fc35718b4066450d"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# CLI и серверный агент

Rediacc состоит из двух частей. CLI `rdc` работает на рабочей станции, а агент Rediacc работает на каждом сервере. Вручную устанавливается только `rdc`. Любая задача запускается из `rdc`.

| | rdc | Агент Rediacc |
|---|-----|-------|
| **Запускается на** | Рабочей станции | Каждом сервере |
| **Подключается через** | SSH | Получает задания от `rdc` |
| **Используется** | Всеми | Управляется через `rdc`, вручную ничего делать не нужно |
| **Установка** | Устанавливается вручную | Устанавливается и обновляется через `rdc` |

> Вся повседневная работа выполняется в `rdc`.

## Как они работают вместе

Каждая команда `rdc` выполняет всю работу с рабочей станции:

1. Читает локальную конфигурацию (`~/.config/rediacc/rediacc.json`)
2. Подключается к серверу по SSH
3. Обновляет агент Rediacc на сервере, если нужна более новая версия
4. Выполняет операцию на сервере
5. Возвращает результат в терминал

Ни ручной сессии SSH, ни шага установки на сервере в этом процессе нет.

## Используйте `rdc` для обычной работы

Все стандартные задачи выполняются через `rdc` на рабочей станции:

```bash
# Set up a new server
rdc machine setup server-1

# Create and start a repository
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Stop a repository
rdc repo down my-app

# Check machine health
rdc machine health server-1
```

Подробное пошаговое руководство см. в разделе [Быстрый старт](/ru/docs/quick-start).

Интерактивную оболочку на сервере открывает команда `rdc term connect server-1`. Небольшой набор команд для работы непосредственно на сервере, например для экстренного восстановления, когда рабочая станция не может подключиться, приведён в разделе [Справочник по серверу](/ru/docs/server-reference). Для них нужны привилегии root (`sudo`).

## Экспериментальная функция: `rdc ops` (локальные VM)

`rdc ops` управляет локальным кластером VM на рабочей станции:

```bash
rdc ops setup              # Install prerequisites (KVM or QEMU)
rdc ops up --basic         # Start a minimal cluster
rdc ops status             # Check VM status
rdc ops ssh --vm-id 1  # SSH into bridge VM
rdc ops ssh --vm-id 1 -c hostname  # Run a command on bridge VM
rdc ops down               # Destroy cluster
```

> Работает через локальный адаптер.

Эти команды выполняются локально, а не через SSH. Полную документацию см. в разделе [Экспериментальные VM](/ru/docs/experimental-vms).

## Примечание о Rediaccfile

`Rediaccfile` запускает и останавливает свои сервисы через `renet compose -- ...`, команду агента Rediacc. Функции Rediaccfile выполняются на сервере, где агент уже установлен, поэтому один и тот же файл работает на любой машине.

С рабочей станции запускайте и останавливайте рабочие нагрузки командами `rdc repo up` и `rdc repo down`.
