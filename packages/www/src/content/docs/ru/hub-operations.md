---
title: "Эксплуатация Hub"
description: "Следите за средами Hub по панели и журналу аудита и очищайте заброшенные данные пользователей."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.3
language: ru
sourceHash: "bd6cf5ea3812b5fc"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Эксплуатация Hub

На этой странице собраны повседневные задачи для работающего Hub: панель, журнал аудита и очистка заброшенных данных пользователей. Об установке читайте в разделе [Hub](/ru/docs/hub).

## Панель

У каждого пользователя есть панель по адресу `/_hub/dashboard` на домене Hub. Она показывает работающие среды с их статусом и шаблоном, ссылки на каждый маршрут, таймеры простоя, а также занятое место на диске, число контейнеров и образов по пользователям. Статистика обновляется примерно каждые 30 секунд.

## Журнал аудита

Каждое инициированное пользователем событие контейнера или образа на персональном daemon (create, start, stop, destroy, kill, pull, push) добавляется одной JSON-строкой в `/var/log/rediacc/hub/<user>.log`:

```json
{"ts":"2026-04-16T05:53:12Z","user":"alice","type":"container","action":"start","resource":"abc123...","attrs":{"image":"hello-world:latest"}}
```

Журнал продолжается при сохранении и восстановлении контрольной точки. Ограничьте его размер через `logrotate`:

```
/var/log/rediacc/hub/*.log {
  daily
  rotate 30
  compress
  missingok
  notifempty
  copytruncate
}
```

## Очистка заброшенных данных

На долго работающих хостах каталоги данных пользователей накапливаются. Сначала посмотрите, а затем удалите те из них, чей daemon уже исчез и которые старше порога (по умолчанию 30 дней):

```bash
sudo renet hub gc <workspace-dir> --dry-run
sudo renet hub gc <workspace-dir> --max-age=30d
```

Чтобы запускать очистку ежедневно, запланируйте команду через таймер systemd (`OnCalendar=daily`, `Persistent=true`), а сервис таймера пусть выполняет вторую команду.

## Остановка среды пользователя

```bash
renet hub status           # all containers, as JSON
renet hub stop alice       # stop one user's container
```

## Связанные материалы

- [Hub](/ru/docs/hub)
- [Конфигурация Hub](/ru/docs/hub-configuration)
- [OAuth для Hub](/ru/docs/hub-oauth)
- [Резервное копирование и восстановление](/ru/docs/backup-restore)
