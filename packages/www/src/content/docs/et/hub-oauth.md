---
title: "Hubi OAuth"
description: "Ühenda Hub OAuth2 pakkujaga, näiteks Nextcloud, Keycloak või GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: et
sourceHash: "730579437467ecf3"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Hubi OAuth

Hub töötab iga standardse OAuth2 pakkujaga. Seaded on keskkonnamuutujad failis `hub/.env`, Hubi teenuse kõrval. Seadistamise kohta vaata [Hub](/et/docs/hub).

## Muutujad

| Muutuja | Tähendus | Nõutav |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | OAuth2 kliendi ID | Jah |
| `HUB_OAUTH_CLIENT_SECRET` | OAuth2 kliendi saladus | Jah |
| `HUB_OAUTH_AUTHORIZE_URL` | Pakkuja autoriseerimise lõpp-punkt | Jah |
| `HUB_OAUTH_TOKEN_URL` | Pakkuja tokeni lõpp-punkt | Jah |
| `HUB_OAUTH_USERINFO_URL` | Pakkuja kasutajateabe lõpp-punkt | Jah |
| `HUB_OAUTH_USERINFO_PATH` | Punktidega tee kasutajanimeni kasutajateabe JSON-is | Jah |
| `HUB_OAUTH_REDIRECT_URI` | Tagasikutse URL-i ülekirjutus, tühjana arvutatakse | Ei |
| `HUB_OAUTH_SCOPES` | Lisaulatused, tühikuga eraldatud | Ei |
| `HUB_SESSION_SECRET` | Seansiküpsiste allkirjastamise kuueteistkümnendsõne, vähemalt 32 baiti | Soovitatav |

Kasutajateabe tee on punktidega eraldatud tee JSON-vastuses. Kujul `{"ocs":{"data":{"id":"alice"}}}` kasuta `ocs.data.id`.

## Pakkuja seaded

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

Iga kasutaja, kes saab seadistatud pakkujaga autentida, võib avada keskkonna. Piira ligipääsu pakkuja juures, näiteks pühendatud OAuth-rakenduse või rühmapoliitikaga.

## Seotud

- [Hub](/et/docs/hub)
- [Hubi seadistus](/et/docs/hub-configuration)
- [Hubi tegevus](/et/docs/hub-operations)
