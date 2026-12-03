---
title: "Секреты репозитория"
description: "Передача учётных данных контейнерам на время развёртывания без записи в образ репозитория и без попадания в форки."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: ru
sourceHash: "47d455188c6a13f1"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Секреты репозитория

Секреты репозитория это учётные данные на время развёртывания: они доставляются контейнерам, не записываясь в зашифрованный образ репозитория. Они хранятся отдельно от данных репозитория, поэтому форк их никогда не наследует. Форк начинает с пустой карты секретов и не может выступать от имени боевой системы перед внешними сервисами.

Секреты только для записи. `get` возвращает дайджест SHA-256, но не значение, и людям, и агентам. Забытое значение ищут в менеджере паролей и ротируют.

Пошаговый разбор (установка, развёртывание, проверка и ротация) смотрите в [руководстве по управлению секретами](/ru/docs/tutorial-managing-secrets).

## Управление секретами

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key DB_HOST --current postgres.internal
```

1. **Создайте** новый ключ с `--current ""`.
2. **Перезапишите или удалите** существующий ключ, передав его прежнее значение в `--current`.
3. **Ротируйте** без знания прежнего значения, передав вместо этого `--rotate-secret`. Это фиксируется в аудите как ротация. `--current` и `--rotate-secret` взаимоисключающие.

`--value -` читает значение из stdin, и оно не попадает в историю оболочки.

## Режимы доставки

| Режим | Доставка | Для чего |
|---|---|---|
| `env` | Экспортируется как `REDIACC_SECRET_<KEY>`, в compose используется как `${REDIACC_SECRET_<KEY>}` | Строки подключения, которые приложение уже читает из окружения |
| `file` | Записывается в файл в памяти на хосте, подключается через `secrets:` в compose и читается по пути `/run/secrets/<name>` | Всё чувствительное. Значение не видно в `docker inspect` и в окружении процесса |

Файл compose, использующий оба режима:

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

Имя в нижнем регистре (`stripe_live_key`) это имя файла внутри контейнера. Хвост пути на хосте в верхнем регистре совпадает с `--key`, переданным в `secret set`. `renet compose` подставляет `${REDIACC_NETWORK_ID}` сам.

## Правила изоляции

- Путь в `secrets:`, `configs:` или `env_file:` compose, указывающий на каталог секретов другого репозитория, отклоняется, и `--unsafe` этого не отменяет.
- Песочница Rediaccfile читает только секреты своего репозитория.
- `rdc repo fork` не копирует секреты. Выполните `rdc repo secret set` для форка, чтобы выдать ему собственные.

## Агенты

`repo secret list` и `repo secret get` доступны ИИ-агентам как инструменты MCP и возвращают только имена и дайджесты. `set` и `unset` остаются в CLI, где агенты проходят тот же барьер `--current`, что и люди. Когда барьер отказывает, ошибка в JSON содержит команды в `errors[].next.options[].run`, которые агент передаёт пользователю дословно. См. [Безопасность ИИ-агентов](/ru/docs/ai-agents-safety).

## Связанные материалы

- [Репозитории](/ru/docs/repositories)
- [Сервисы](/ru/docs/services)
- [Шпаргалка по командам](/ru/docs/rdc-cheat-sheet#per-repo-secrets)
