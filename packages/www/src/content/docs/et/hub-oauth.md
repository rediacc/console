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
sourceHash: "442892003ed3dd89"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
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
| `HUB_ALLOWED_GROUPS` | Rühmad, mille liikmed võivad sisse logida, komadega eraldatud; ainult `*` tähendab kõiki | Jah |
| `HUB_OAUTH_GROUPS_PATH` | Punktidega tee rühmadeni kasutajateabe JSON-is, vaikimisi `groups` kasutajanime kõrval | Ei |
| `HUB_ADMIN_USERS` | Administraatorite kasutajanimed, komadega eraldatud | Ei |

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

Pakkuja juures sisselogimisest ei piisa. Hub laseb kasutaja sisse ainult siis, kui üks kasutaja rühmadest on muutujas `HUB_ALLOWED_GROUPS`. Ta loeb rühmad kasutajateabe vastusest, vaikimisi väljalt `groups` kasutajanime kõrval. Ilma muutujata `HUB_ALLOWED_GROUPS` keeldutakse igast sisselogimisest. Väärtus `*` üksinda laseb sisse kõik, kes saavad pakkuja juures sisse logida.

GitHub ei saada selles vastuses rühmi, seega rühmanimed sellega ei tööta ja `*` laseb sisse iga GitHubi konto. Kui ligipääsu tuleb piirata, kasuta pakkujat, mis saadab rühmad.

Sisselogimine kehtib kõige rohkem 24 tundi. Kehtivus lõpeb varem väljalogimisel, käsuga `sudo renet hub signout <username>` või `--all`, või siis, kui Hub taaskäivitub muudetud sisselogimisseadetega. Ükski muu taaskäivitus kedagi välja ei logi.

Kasutaja eemaldamine pakkuja juures hakkab kehtima järgmisel sisselogimisel. [Hubi tegevus](/et/docs/hub-operations) näitab, kuidas ligipääs kohe lõpetada.

Määra esmalt `HUB_ALLOWED_GROUPS` failis `hub/.env`, seejärel uuenda agenti käsuga `rdc machine setup <machine>`.

## Seotud

- [Hub](/et/docs/hub)
- [Hubi seadistus](/et/docs/hub-configuration)
- [Hubi tegevus](/et/docs/hub-operations)
