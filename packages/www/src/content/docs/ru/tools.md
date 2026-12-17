---
title: "Инструменты"
description: "Синхронизация файлов, открытие терминалов, туннели портов и подключение VS Code к машинам и репозиториям по SSH."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: ru
sourceHash: "bb3fdb758215a1a5"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Инструменты

Четыре команды охватывают повседневную работу с машинами и репозиториями: `repo sync` переносит файлы, `term` открывает оболочки, `repo logs` и `repo exec` обращаются к контейнерам, а `vscode` открывает редактор. Все они работают по SSH и не требуют агента на сервере. Самообновление CLI описано в разделе [Установка](/ru/docs/installation).

## Синхронизация файлов

`repo sync` использует rsync по SSH. Удалённые пути отсчитываются от точки монтирования репозитория.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

При загрузке `--local` принимает несколько путей. `--remote` и `--remote-file` взаимоисключающие, а `--remote-file` принимает ровно один локальный файл.

| Параметр | Описание |
|--------|-------------|
| `--dry-run` | Показать изменения без передачи |
| `--mirror` | Удалить лишние файлы в месте назначения; только для источников-каталогов |
| `--verify` | Проверить контрольные суммы после передачи |
| `--exclude <patterns...>` | Пропустить подходящие пути |

## Открытие терминала

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Имя машины открывает оболочку на сервере. Имя репозитория открывает оболочку внутри песочницы репозитория, где `DOCKER_HOST` указывает на собственный daemon репозитория, поэтому `docker ps` показывает только его контейнеры. `-c` выполняет одну команду и завершается.

## Доступ к контейнерам

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Обе команды называют контейнер через `-c`. `repo logs` также принимает `--lines <n>` и `--timestamps`. `repo exec` принимает `-i`, чтобы держать stdin открытым (оболочке это нужно), и `-u <user>`.

Состояние контейнеров по всей машине выводит `rdc machine status server-1 --containers`.

## Проброс порта

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Туннель открывает локальный порт, ведущий к контейнеру. Без `--port` команда определяет порт единственного работающего контейнера.

## Использование VS Code

Установите расширение [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh), затем выполните:

```bash
rdc vscode connect my-app
```

Команда находит VS Code, записывает конфигурацию SSH и открывает окно Remote SSH по пути репозитория. Связанные команды:

`rdc vscode list` показывает созданные подключения, `rdc vscode cleanup` удаляет их (`--all` для всех), а `rdc vscode check` проверяет VS Code и расширение.

### VS Code в браузере

Без локального VS Code можно отдавать редактор из песочницы репозитория и открывать его в любом браузере:

```bash
rdc vscode connect my-app --browser
```

Сервер редактора один раз устанавливается на машине и работает внутри песочницы, поэтому дерево файлов и терминал видят ровно то, что видит репозиторий. Туннель SSH и URL для каждой сессии открывают браузер. Сервер продолжает работать после закрытия туннеля, поэтому повторное подключение использует его. Управляйте им через `rdc vscode serve status my-app` и `rdc vscode serve stop my-app`.

| Параметр | Описание |
|--------|-------------|
| `--no-open` | Вывести URL вместо открытия браузера |
| `--url-only` | Вывести одну строку с URL для скриптов и держать туннель |
| `--server-provider <id>` | `openvscode` (по умолчанию) или `code-server` |
| `--server-archive <file>` | Установить из архива, уже лежащего на машине, без интернета |

## Связанные материалы

- [Репозитории](/ru/docs/repositories)
- [CLI и серверный агент](/ru/docs/rdc-vs-renet)
- [Шпаргалка](/ru/docs/rdc-cheat-sheet)
- [Устранение неполадок](/ru/docs/troubleshooting)
