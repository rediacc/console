---
title: "Шпаргалка по CLI RDC"
description: "Краткая справка по командам rdc, нужным при каждом развёртывании. Добавьте --help к любой команде, чтобы увидеть все параметры."
category: Guides
tags:
  - cli
subcategory: cli-tools
order: 3
cardGrid: true
language: ru
sourceHash: "8ad1b19a5069fd5c"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

# Шпаргалка по CLI RDC

Команды, которые нужны при каждом развёртывании, сгруппированные по задачам. Репозиторий задаётся ссылкой: `name`, `name:tag` для форка, при необходимости `name@machine`. Команды резервного копирования и миграции собраны в [шпаргалке по резервному копированию](/ru/docs/rdc-cheat-sheet-backup). Запустите любую команду с `--help`, чтобы увидеть все параметры.

## Жизненный цикл репозитория

| Команда | Описание |
|---------|-------------|
| `rdc repo create <repo> -m <machine> --size <size>` | Создать репозиторий |
| `rdc repo up <repo>` | Смонтировать и развернуть репозиторий |
| `rdc repo down <repo>` | Остановить репозиторий; `--unmount` также блокирует его |
| `rdc repo list [-m <machine>]` | Показать список репозиториев |
| `rdc repo fork <repo> --tag <tag>` | Почти мгновенный форк, разделяющий неизменённые данные; `--up` запускает его |
| `rdc repo promote <repo>:<tag>` | Перевести проверенный форк в рабочую среду |
| `rdc repo resize <repo> --size <size>` | Изменить размер остановленного репозитория; `repo expand` увеличивает работающий |
| `rdc repo delete <repo>` | Удалить репозиторий |

## Секреты репозитория

Учётные данные на время развёртывания, только для записи. `get` возвращает дайджест, а не значение. Форки секреты не наследуют, поэтому задавайте их для форка явно. См. [Репозитории](/ru/docs/repositories-secrets).

| Команда | Описание |
|---------|-------------|
| `rdc repo secret set <repo> --key <KEY> --value - --current ""` | Создать секрет, значение читается из stdin; `--mode env\|file` выбирает способ доставки |
| `rdc repo secret unset <repo> --key <KEY> --current -` | Удалить секрет, передав его значение через stdin как доказательство; затем задать новое. `--rotate-secret` пропускает проверку и фиксируется в аудите |
| `rdc repo secret list <repo>` | Имена и режимы доставки |
| `rdc repo secret get <repo> --key <KEY>` | Дайджест и режим |
| `rdc repo secret unset <repo> --key <KEY> --current <prev>` | Удалить секрет |

## Машины

| Команда | Описание |
|---------|-------------|
| `rdc machine add <machine> --ip <host> --user <user>` | Зарегистрировать машину |
| `rdc machine setup <machine>` | Подготовить машину |
| `rdc machine status <machine>` | Полный статус; добавьте `--system`, `--containers`, `--repositories`, `--services`, `--network` или `--block-devices`, чтобы сузить вывод |
| `rdc machine prune <machine>` | Удалить осиротевшие ресурсы; `--dry-run` показывает результат заранее |
| `rdc machine deprovision <machine>` | Уничтожить машину, созданную в облаке |

## Терминал, контейнеры и синхронизация

| Команда | Описание |
|---------|-------------|
| `rdc term connect <machine\|repo>` | Оболочка на машине или внутри репозитория |
| `rdc term connect <repo> -c "<command>"` | Выполнить одну команду и выйти |
| `rdc repo sync upload <repo> --local <paths...>` | Загрузить файлы или каталоги |
| `rdc repo sync download <repo> --local <dir>` | Скачать каталог |
| `rdc repo logs <repo> -c <container> --follow` | Потоковый вывод журналов контейнера |
| `rdc repo exec <repo> -c <container> -- <command>` | Выполнить команду в контейнере; `-i` открывает оболочку |
| `rdc repo tunnel <repo> -c <container> --port <port>` | Пробросить порт контейнера |
| `rdc vscode connect <repo>` | Удалённая сессия по SSH; `--browser` открывает редактор в браузере |

## Конфигурация

| Команда | Описание |
|---------|-------------|
| `rdc config init <name>` | Создать именованную конфигурацию |
| `rdc config list` | Список конфигураций; `show` и `current` показывают подробности |
| `rdc --config <name> <command>` | Выполнить с именованной конфигурацией |
| `rdc doctor` | Проверить инструменты и настройку |

## Обратная связь

| Команда | Описание |
|---------|-------------|
| `rdc feedback report --last` | Показать отчёт по последней неудачной команде; `--yes` отправляет его |
| `rdc feedback list` | Отслеживать отчёты |

## Связанные материалы

- [Шпаргалка по резервному копированию](/ru/docs/rdc-cheat-sheet-backup)
- [Справочник CLI](/ru/docs/cli-application)
- [Инструменты](/ru/docs/tools)
- [Устранение неполадок](/ru/docs/troubleshooting)
