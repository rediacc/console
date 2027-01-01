---
title: "OAuth pentru Hub"
description: "Conectați Hub la un furnizor OAuth2 precum Nextcloud, Keycloak sau GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: ro
sourceHash: "442892003ed3dd89"
---

# OAuth pentru Hub

Hub funcționează cu orice furnizor OAuth2 standard. Setările sunt variabile de mediu din `hub/.env`, lângă serviciul Hub. Pentru configurare, vedeți [Hub](/ro/docs/hub).

## Variabile

| Variabilă | Semnificație | Obligatorie |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | ID-ul de client OAuth2 | Da |
| `HUB_OAUTH_CLIENT_SECRET` | Secretul de client OAuth2 | Da |
| `HUB_OAUTH_AUTHORIZE_URL` | Endpointul de autorizare al furnizorului | Da |
| `HUB_OAUTH_TOKEN_URL` | Endpointul de token al furnizorului | Da |
| `HUB_OAUTH_USERINFO_URL` | Endpointul userinfo al furnizorului | Da |
| `HUB_OAUTH_USERINFO_PATH` | Calea cu puncte către numele de utilizator din JSON-ul userinfo | Da |
| `HUB_OAUTH_REDIRECT_URI` | Înlocuiește URL-ul de callback, care este calculat când valoarea este goală | Nu |
| `HUB_OAUTH_SCOPES` | Scope-uri suplimentare, separate prin spații | Nu |
| `HUB_SESSION_SECRET` | Șir hexazecimal pentru semnarea cookie-urilor de sesiune, 32 de octeți sau mai mult | Recomandată |
| `HUB_ALLOWED_GROUPS` | Grupurile ai căror membri se pot conecta, separate prin virgule; `*` singur pentru toți | Da |
| `HUB_OAUTH_GROUPS_PATH` | Calea cu puncte către grupurile din JSON-ul userinfo, în mod implicit `groups` lângă numele de utilizator | Nu |
| `HUB_ADMIN_USERS` | Numele de utilizator ale administratorilor, separate prin virgule | Nu |

Calea userinfo este o cale separată prin puncte în răspunsul JSON. Pentru `{"ocs":{"data":{"id":"alice"}}}`, folosiți `ocs.data.id`.

## Setările furnizorilor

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

Autentificarea la furnizor nu este suficientă. Hub permite accesul unui utilizator numai când unul dintre grupurile acestuia se află în `HUB_ALLOWED_GROUPS`. Grupurile sunt citite din răspunsul userinfo, în mod implicit din câmpul `groups` de lângă numele de utilizator. Fără `HUB_ALLOWED_GROUPS`, orice conectare este refuzată. Valoarea `*` singură permite accesul oricui se poate autentifica la furnizor.

GitHub nu trimite grupuri în acest răspuns, deci numele de grupuri nu funcționează cu el, iar `*` permite accesul oricărui cont GitHub. Folosiți un furnizor care trimite grupuri atunci când accesul trebuie limitat.

O conectare durează cel mult 24 de ore. Se încheie mai devreme la deconectare, cu `sudo renet hub signout <username>` sau `--all`, ori când Hub repornește cu setări de conectare modificate. Nicio altă repornire nu deconectează pe nimeni.

Eliminarea unui utilizator la furnizor are efect la următoarea conectare. [Operarea Hub](/ro/docs/hub-operations) arată cum încheiați accesul imediat.

Setați mai întâi `HUB_ALLOWED_GROUPS` în `hub/.env`, apoi actualizați agentul cu `rdc machine setup <machine>`.

## Pagini conexe

- [Hub](/ro/docs/hub)
- [Configurarea Hub](/ro/docs/hub-configuration)
- [Operarea Hub](/ro/docs/hub-operations)
