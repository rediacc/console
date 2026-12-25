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
sourceHash: "442892003ed3dd89"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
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
| `HUB_ALLOWED_GROUPS` | Gruppi i cui membri possono accedere, separati da virgole; `*` da solo per tutti | Sì |
| `HUB_OAUTH_GROUPS_PATH` | Percorso a punti verso i gruppi nel JSON di userinfo, per impostazione predefinita `groups` accanto al nome utente | No |
| `HUB_ADMIN_USERS` | Nomi utente degli amministratori, separati da virgole | No |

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

Accedere presso il provider non basta. L'Hub fa entrare un utente solo quando uno dei suoi gruppi è in `HUB_ALLOWED_GROUPS`. Legge i gruppi dalla risposta userinfo, per impostazione predefinita dal campo `groups` accanto al nome utente. Senza `HUB_ALLOWED_GROUPS` ogni accesso viene rifiutato. Il valore `*` da solo fa entrare tutti quelli che possono accedere presso il provider.

GitHub non invia gruppi in questa risposta, quindi i nomi di gruppo non funzionano con esso, e `*` fa entrare qualsiasi account GitHub. Usa un provider che invia i gruppi quando l'accesso deve essere limitato.

Un accesso dura al massimo 24 ore. Termina prima con la disconnessione, con `sudo renet hub signout <username>` o `--all`, oppure quando l'Hub si riavvia con impostazioni di accesso modificate. Qualsiasi altro riavvio non disconnette nessuno.

La rimozione di un utente presso il provider ha effetto dall'accesso successivo. [Operazioni dell'Hub](/it/docs/hub-operations) mostra come terminare subito l'accesso.

Imposta prima `HUB_ALLOWED_GROUPS` in `hub/.env`, poi aggiorna l'agente con `rdc machine setup <machine>`.

## Correlati

- [Hub](/it/docs/hub)
- [Configurazione dell'Hub](/it/docs/hub-configuration)
- [Operazioni dell'Hub](/it/docs/hub-operations)
