---
title: "Hub OAuth"
description: "Verbind de Hub met een OAuth2-provider zoals Nextcloud, Keycloak of GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: nl
sourceHash: "442892003ed3dd89"
---

# Hub OAuth

De Hub werkt met elke standaard OAuth2-provider. De instellingen zijn omgevingsvariabelen in `hub/.env`, naast de Hub-dienst. Zie [Hub](/nl/docs/hub) voor de installatie.

## Variabelen

| Variabele | Betekenis | Verplicht |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | OAuth2-client-id | Ja |
| `HUB_OAUTH_CLIENT_SECRET` | OAuth2-clientgeheim | Ja |
| `HUB_OAUTH_AUTHORIZE_URL` | Autorisatie-eindpunt van de provider | Ja |
| `HUB_OAUTH_TOKEN_URL` | Token-eindpunt van de provider | Ja |
| `HUB_OAUTH_USERINFO_URL` | Userinfo-eindpunt van de provider | Ja |
| `HUB_OAUTH_USERINFO_PATH` | Puntpad naar de gebruikersnaam in de userinfo-JSON | Ja |
| `HUB_OAUTH_REDIRECT_URI` | Vervangt de callback-URL, wordt berekend als deze leeg is | Nee |
| `HUB_OAUTH_SCOPES` | Extra scopes, gescheiden door spaties | Nee |
| `HUB_SESSION_SECRET` | Hex-tekenreeks voor het ondertekenen van sessiecookies, 32 bytes of meer | Aanbevolen |
| `HUB_ALLOWED_GROUPS` | Groepen waarvan de leden mogen inloggen, gescheiden door komma's; alleen `*` voor iedereen | Ja |
| `HUB_OAUTH_GROUPS_PATH` | Puntpad naar de groepen in de userinfo-JSON, standaard `groups` naast de gebruikersnaam | Nee |
| `HUB_ADMIN_USERS` | Gebruikersnamen van beheerders, gescheiden door komma's | Nee |

Het userinfo-pad is een pad in het JSON-antwoord, met punten als scheidingsteken. Gebruik voor `{"ocs":{"data":{"id":"alice"}}}` de waarde `ocs.data.id`.

## Instellingen per provider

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

Inloggen bij de provider is niet genoeg. De Hub laat een gebruiker alleen toe als een van de groepen van die gebruiker in `HUB_ALLOWED_GROUPS` staat. De Hub leest de groepen uit het userinfo-antwoord, standaard uit het veld `groups` naast de gebruikersnaam. Zonder `HUB_ALLOWED_GROUPS` wordt elke login geweigerd. Met alleen de waarde `*` wordt iedereen toegelaten die bij de provider kan inloggen.

GitHub stuurt in dit antwoord geen groepen mee, dus groepsnamen werken daar niet, en `*` laat elk GitHub-account toe. Gebruik een provider die groepen meestuurt als de toegang beperkt moet worden.

Een login is hoogstens 24 uur geldig. Hij eindigt eerder bij uitloggen, met `sudo renet hub signout <username>` of `--all`, of wanneer de Hub herstart met gewijzigde login-instellingen. Bij elke andere herstart wordt niemand uitgelogd.

Een gebruiker verwijderen bij de provider werkt pas bij de volgende login. [Beheer van de Hub](/nl/docs/hub-operations) laat zien hoe u de toegang meteen beëindigt.

Stel eerst `HUB_ALLOWED_GROUPS` in `hub/.env` in en werk daarna de agent bij met `rdc machine setup <machine>`.

## Gerelateerd

- [Hub](/nl/docs/hub)
- [Hub configureren](/nl/docs/hub-configuration)
- [Beheer van de Hub](/nl/docs/hub-operations)
