---
title: "Hub OAuth"
description: "Свържете Hub с OAuth2 доставчик като Nextcloud, Keycloak или GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: bg
sourceHash: "442892003ed3dd89"
---

# Hub OAuth

Hub работи с всеки стандартен OAuth2 доставчик. Настройките са променливи на средата в `hub/.env`, до услугата Hub. За инсталирането вижте [Hub](/bg/docs/hub).

## Променливи

| Променлива | Значение | Задължителна |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | OAuth2 идентификатор на клиента | Да |
| `HUB_OAUTH_CLIENT_SECRET` | OAuth2 тайна на клиента | Да |
| `HUB_OAUTH_AUTHORIZE_URL` | Адрес за оторизация на доставчика | Да |
| `HUB_OAUTH_TOKEN_URL` | Адрес за токени на доставчика | Да |
| `HUB_OAUTH_USERINFO_URL` | Адрес за информация за потребителя на доставчика | Да |
| `HUB_OAUTH_USERINFO_PATH` | Път с точки до потребителското име в userinfo JSON | Да |
| `HUB_OAUTH_REDIRECT_URI` | Собствен URL за обратно извикване; ако е празен, се изчислява автоматично | Не |
| `HUB_OAUTH_SCOPES` | Допълнителни обхвати, разделени с интервали | Не |
| `HUB_SESSION_SECRET` | Шестнадесетичен низ за подписване на сесийните бисквитки, поне 32 байта | Препоръчителна |
| `HUB_ALLOWED_GROUPS` | Групи, чиито членове могат да влизат, разделени със запетаи; `*` без други стойности означава всички | Да |
| `HUB_OAUTH_GROUPS_PATH` | Път с точки до групите в userinfo JSON, по подразбиране `groups` до потребителското име | Не |
| `HUB_ADMIN_USERS` | Потребителски имена на администраторите, разделени със запетаи | Не |

Пътят за userinfo е път в JSON отговора с части, разделени с точки. За `{"ocs":{"data":{"id":"alice"}}}` използвайте `ocs.data.id`.

## Настройки за доставчиците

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

Влизането при доставчика не е достатъчно. Hub пуска потребител само когато някоя от неговите групи е в `HUB_ALLOWED_GROUPS`. Групите се четат от отговора на userinfo, по подразбиране от полето `groups` до потребителското име. Без `HUB_ALLOWED_GROUPS` всяко влизане се отказва. Стойността `*` сама по себе си пуска всеки, който може да влезе при доставчика.

GitHub не изпраща групи в този отговор, затова имената на групи не работят с него, а `*` пуска всеки GitHub акаунт. Когато достъпът трябва да е ограничен, използвайте доставчик, който изпраща групи.

Едно влизане трае най-много 24 часа. То приключва по-рано при изход, със `sudo renet hub signout <username>` или `--all`, или когато Hub се рестартира с променени настройки за влизане. Никое друго рестартиране не прекратява ничие влизане.

Премахването на потребител при доставчика влиза в сила при следващото влизане. [Поддръжка на Hub](/bg/docs/hub-operations) показва как да прекратите достъпа веднага.

Първо задайте `HUB_ALLOWED_GROUPS` в `hub/.env`, след което обновете агента с `rdc machine setup <machine>`.

## Свързани теми

- [Hub](/bg/docs/hub)
- [Конфигурация на Hub](/bg/docs/hub-configuration)
- [Поддръжка на Hub](/bg/docs/hub-operations)
