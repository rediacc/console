---
title: "Быстрый старт"
description: "Установка rdc, добавление сервера и запуск контейнерного сервиса в зашифрованном репозитории."
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: ru
sourceHash: "221846a8e7bff970"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Быстрый старт

Rediacc запускает зашифрованные изолированные контейнерные среды на серверах, принадлежащих клиенту. Репозиторий это один зашифрованный файл на диске; после монтирования он становится папкой со своим Docker daemon и данными приложения. На этой странице показан путь от чистой рабочей станции до работающего сервиса и его форка.

Задействованы два инструмента. `rdc` это CLI на рабочей станции. Агент Rediacc работает на сервере и устанавливается командой `rdc machine setup`, поэтому на сервере вручную ничего не устанавливается.

## Установка CLI

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` проверяет инструменты и ключ SSH. Windows, менеджеры пакетов и Docker описаны в разделе [Установка](/ru/docs/installation); требования к серверу описаны в разделе [Требования](/ru/docs/requirements).

## Ключ SSH для rdc

Сервер должен доверять открытому ключу рабочей станции.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Добавление и настройка сервера

Если у вас есть аккаунт, перед добавлением сервера выполните `rdc auth login`, а затем [`rdc vault enable`](/ru/docs/config-storage-sync). После этого на портале аккаунта будут видны серверы и приложения этого компьютера.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Настройка сканирует ключи хоста, устанавливает агент Rediacc и создаёт зашифрованное хранилище данных. Параметры описаны в разделе [Настройка машины](/ru/docs/setup).

## Создание и запуск репозитория

1. Создайте репозиторий на 2 ГБ. Он монтируется, и его Docker daemon запускается:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Выведите список шаблонов и примените один из них. Репозиторию нужны `docker-compose.yml` и `Rediaccfile`, прежде чем что-либо запустится:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Запустите сервисы, затем проверьте состояние:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` при необходимости монтирует репозиторий.

## Работа внутри репозитория

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code и терминал открываются внутри песочницы репозитория, где `docker ps` показывает только контейнеры этого репозитория. Туннель пробрасывает порт контейнера на `localhost`. Передача файлов и другие возможности описаны в разделе [Инструменты](/ru/docs/tools).

## Форк репозитория

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Форк это изолированная копия, которая разделяет неизменённые данные с оригиналом, поэтому она готова за секунды, каким бы большим ни был репозиторий. Это безопасное место, чтобы проверить миграцию или обновление. Удаление форка оставляет оригинал нетронутым.

## Резервное копирование и перенос

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Снимки попадают в хранилище чанков, для которого нужны сервер учётных записей и лицензированный репозиторий. `repo push` копирует репозиторий на другую машину. О расписаниях, хранении и восстановлении читайте в разделе [Резервное копирование и восстановление](/ru/docs/backup-restore).

## Связанные материалы

- [Репозитории](/ru/docs/repositories): изменение размера, форк и promote
- [Сервисы](/ru/docs/services): Rediaccfile
- [Сеть](/ru/docs/networking): домены и TLS
- [Архитектура](/ru/docs/architecture): модель изоляции
- [Руководство по миграции](/ru/docs/migration): перенос существующего проекта
- [Правила Rediacc](/ru/docs/rules-of-rediacc): перед первым развёртыванием в рабочей среде
- [Устранение неполадок](/ru/docs/troubleshooting)
