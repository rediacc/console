---
title: "OAuth i Hub"
description: "Forbind Hub med en OAuth2-udbyder som Nextcloud, Keycloak eller GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: da
sourceHash: "442892003ed3dd89"
---

# OAuth i Hub

Hub virker med enhver standard OAuth2-udbyder. Indstillingerne er miljøvariabler i `hub/.env` ved siden af Hub-tjenesten. Se [Hub](/da/docs/hub) om opsætningen.

## Variabler

| Variabel | Betydning | Påkrævet |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | OAuth2-klient-ID | Ja |
| `HUB_OAUTH_CLIENT_SECRET` | OAuth2-klienthemmelighed | Ja |
| `HUB_OAUTH_AUTHORIZE_URL` | Udbyderens authorize-endpoint | Ja |
| `HUB_OAUTH_TOKEN_URL` | Udbyderens token-endpoint | Ja |
| `HUB_OAUTH_USERINFO_URL` | Udbyderens userinfo-endpoint | Ja |
| `HUB_OAUTH_USERINFO_PATH` | Punktsti til brugernavnet i userinfo-JSON'en | Ja |
| `HUB_OAUTH_REDIRECT_URI` | Tilsidesættelse af callback-URL'en, beregnes, når den er tom | Nej |
| `HUB_OAUTH_SCOPES` | Ekstra scopes, adskilt af mellemrum | Nej |
| `HUB_SESSION_SECRET` | Hex-streng til signering af sessionscookies, 32 bytes eller mere | Anbefalet |
| `HUB_ALLOWED_GROUPS` | Grupper, hvis medlemmer må logge ind, adskilt af kommaer; `*` alene for alle | Ja |
| `HUB_OAUTH_GROUPS_PATH` | Punktsti til grupperne i userinfo-JSON'en, som standard `groups` ved siden af brugernavnet | Nej |
| `HUB_ADMIN_USERS` | Administratorernes brugernavne, adskilt af kommaer | Nej |

Userinfo-stien er en punktsepareret sti ind i JSON-svaret. For `{"ocs":{"data":{"id":"alice"}}}` skal du bruge `ocs.data.id`.

## Indstillinger pr. udbyder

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

Det er ikke nok at logge ind hos udbyderen. Hub lukker kun en bruger ind, når en af brugerens grupper står i `HUB_ALLOWED_GROUPS`. Den læser grupperne i userinfo-svaret, som standard i feltet `groups` ved siden af brugernavnet. Uden `HUB_ALLOWED_GROUPS` afvises alle logins. Værdien `*` alene lukker alle ind, der kan logge ind hos udbyderen.

GitHub sender ingen grupper i dette svar, så gruppenavne virker ikke med GitHub, og `*` lukker alle GitHub-konti ind. Brug en udbyder, der sender grupper, når adgangen skal begrænses.

Et login varer højst 24 timer. Det slutter tidligere, når brugeren logger ud, med `sudo renet hub signout <username>` eller `--all`, eller når Hub genstarter med ændrede loginindstillinger. Ingen anden genstart logger nogen ud.

Når en bruger fjernes hos udbyderen, får det virkning ved næste login. [Drift af Hub](/da/docs/hub-operations) viser, hvordan du afslutter adgangen med det samme.

Sæt først `HUB_ALLOWED_GROUPS` i `hub/.env`, og opdater derefter agenten med `rdc machine setup <machine>`.

## Relateret

- [Hub](/da/docs/hub)
- [Konfiguration af Hub](/da/docs/hub-configuration)
- [Drift af Hub](/da/docs/hub-operations)
