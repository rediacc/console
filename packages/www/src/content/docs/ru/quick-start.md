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
sourceHash: "4f2aa69d749ca293"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Быстрый старт

Rediacc запускает зашифрованные изолированные контейнерные среды на серверах, принадлежащих клиенту. Репозиторий это один зашифрованный файл на диске; после монтирования он становится папкой со своим Docker daemon и данными приложения. На этой странице показан путь от чистой рабочей станции до работающего сервиса и его форка.

Задействованы два инструмента. `rdc` это CLI на рабочей станции. `renet` работает на сервере и устанавливается командой `rdc machine setup`, поэтому на сервере вручную ничего не устанавливается.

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

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Настройка сканирует ключи хоста, устанавливает renet и создаёт зашифрованное хранилище данных. Параметры описаны в разделе [Настройка машины](/ru/docs/setup).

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

Форк это клон с копированием при записи, который создаётся за постоянное время, каким бы большим ни был репозиторий. Это безопасное место, чтобы проверить миграцию или обновление. Удаление форка оставляет оригинал нетронутым.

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
