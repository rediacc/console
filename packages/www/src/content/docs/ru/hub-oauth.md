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
sourceHash: "730579437467ecf3"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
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

Открыть среду может любой пользователь, который проходит аутентификацию у настроенного провайдера. Ограничивайте доступ на стороне провайдера, например отдельным OAuth-приложением или политикой групп.

## Связанные материалы

- [Hub](/ru/docs/hub)
- [Конфигурация Hub](/ru/docs/hub-configuration)
- [Эксплуатация Hub](/ru/docs/hub-operations)
