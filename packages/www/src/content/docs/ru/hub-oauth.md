---
title: "OAuth для Hub"
description: "Подключите Hub к провайдеру OAuth2, например Nextcloud, Keycloak или GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: ru
sourceHash: "442892003ed3dd89"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# OAuth для Hub

Hub работает с любым стандартным провайдером OAuth2. Настройки задаются переменными окружения в `hub/.env`, рядом с сервисом Hub. О настройке самого Hub читайте в разделе [Hub](/ru/docs/hub).

## Переменные

| Переменная | Значение | Обязательна |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | Идентификатор клиента OAuth2 | Да |
| `HUB_OAUTH_CLIENT_SECRET` | Секрет клиента OAuth2 | Да |
| `HUB_OAUTH_AUTHORIZE_URL` | Endpoint авторизации провайдера | Да |
| `HUB_OAUTH_TOKEN_URL` | Endpoint токенов провайдера | Да |
| `HUB_OAUTH_USERINFO_URL` | Endpoint userinfo провайдера | Да |
| `HUB_OAUTH_USERINFO_PATH` | Путь через точки к имени пользователя в JSON userinfo | Да |
| `HUB_OAUTH_REDIRECT_URI` | Переопределение callback URL, при пустом значении вычисляется | Нет |
| `HUB_OAUTH_SCOPES` | Дополнительные scope через пробел | Нет |
| `HUB_SESSION_SECRET` | Hex-строка для подписи cookie сессии, 32 байта или больше | Рекомендуется |
| `HUB_ALLOWED_GROUPS` | Группы, участникам которых разрешён вход, через запятую; одно только значение `*` разрешает вход всем | Да |
| `HUB_OAUTH_GROUPS_PATH` | Путь через точки к группам в JSON userinfo, по умолчанию `groups` рядом с именем пользователя | Нет |
| `HUB_ADMIN_USERS` | Имена пользователей-администраторов, через запятую | Нет |

Путь userinfo записывается через точки и ведёт внутрь JSON-ответа. Для `{"ocs":{"data":{"id":"alice"}}}` используйте `ocs.data.id`.

## Настройки провайдеров

Nextcloud:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://cloud.example.com/apps/oauth2/authorize
HUB_OAUTH_TOKEN_URL=https://cloud.example.com/apps/oauth2/api/v1/token
HUB_OAUTH_USERINFO_URL=https://cloud.example.com/ocs/v2.php/cloud/user?format=json
HUB_OAUTH_USERINFO_PATH=ocs.data.id
```

Keycloak:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://auth.example.com/realms/master/protocol/openid-connect/auth
HUB_OAUTH_TOKEN_URL=https://auth.example.com/realms/master/protocol/openid-connect/token
HUB_OAUTH_USERINFO_URL=https://auth.example.com/realms/master/protocol/openid-connect/userinfo
HUB_OAUTH_USERINFO_PATH=preferred_username
```

GitHub:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://github.com/login/oauth/authorize
HUB_OAUTH_TOKEN_URL=https://github.com/login/oauth/access_token
HUB_OAUTH_USERINFO_URL=https://api.github.com/user
HUB_OAUTH_USERINFO_PATH=login
HUB_OAUTH_SCOPES=read:user
```

Войти у провайдера недостаточно. Hub впускает пользователя, только если одна из его групп указана в `HUB_ALLOWED_GROUPS`. Группы он читает из ответа userinfo, по умолчанию из поля `groups` рядом с именем пользователя. Без `HUB_ALLOWED_GROUPS` любой вход отклоняется. Одно только значение `*` впускает всех, кто может войти у провайдера.

GitHub не передаёт группы в этом ответе, поэтому названия групп с ним не работают, а `*` впускает любую учётную запись GitHub. Если доступ нужно ограничить, используйте провайдера, который передаёт группы.

Вход действует не более 24 часов. Он перестаёт действовать раньше при выходе, после `sudo renet hub signout <username>` (или с `--all`) либо при перезапуске Hub с изменёнными настройками входа. Любой другой перезапуск никого не выводит из системы.

Удаление пользователя у провайдера вступает в силу при следующем входе. Как прекратить доступ сразу, описано в разделе [Эксплуатация Hub](/ru/docs/hub-operations).

Сначала задайте `HUB_ALLOWED_GROUPS` в `hub/.env`, затем обновите агент командой `rdc machine setup <machine>`.

## Связанные материалы

- [Hub](/ru/docs/hub)
- [Конфигурация Hub](/ru/docs/hub-configuration)
- [Эксплуатация Hub](/ru/docs/hub-operations)
