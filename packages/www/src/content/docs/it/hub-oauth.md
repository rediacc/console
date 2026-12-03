---
title: "OAuth dell'Hub"
description: "Collega l'Hub a un provider OAuth2 come Nextcloud, Keycloak o GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: it
sourceHash: "730579437467ecf3"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# OAuth dell'Hub

L'Hub funziona con qualsiasi provider OAuth2 standard. Le impostazioni sono variabili d'ambiente in `hub/.env`, accanto al servizio Hub. Per la configurazione, vedi [Hub](/it/docs/hub).

## Variabili

| Variabile | Significato | Obbligatoria |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | Client ID OAuth2 | Sì |
| `HUB_OAUTH_CLIENT_SECRET` | Client secret OAuth2 | Sì |
| `HUB_OAUTH_AUTHORIZE_URL` | Endpoint authorize del provider | Sì |
| `HUB_OAUTH_TOKEN_URL` | Endpoint token del provider | Sì |
| `HUB_OAUTH_USERINFO_URL` | Endpoint userinfo del provider | Sì |
| `HUB_OAUTH_USERINFO_PATH` | Percorso a punti verso il nome utente nel JSON di userinfo | Sì |
| `HUB_OAUTH_REDIRECT_URI` | URL di callback sostitutivo, calcolato se vuoto | No |
| `HUB_OAUTH_SCOPES` | Scope aggiuntivi, separati da spazi | No |
| `HUB_SESSION_SECRET` | Stringa esadecimale per firmare i cookie di sessione, di almeno 32 byte | Consigliata |

Il percorso di userinfo è un percorso separato da punti nella risposta JSON. Per `{"ocs":{"data":{"id":"alice"}}}`, usa `ocs.data.id`.

## Impostazioni dei provider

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

Qualsiasi utente che può autenticarsi con il provider configurato può aprire un ambiente. Limita l'accesso presso il provider, per esempio con un'applicazione OAuth dedicata o una policy di gruppo.

## Correlati

- [Hub](/it/docs/hub)
- [Configurazione dell'Hub](/it/docs/hub-configuration)
- [Operazioni dell'Hub](/it/docs/hub-operations)
