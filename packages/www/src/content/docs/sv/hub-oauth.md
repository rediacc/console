---
title: "OAuth för Hub"
description: "Anslut Hub till en OAuth2-leverantör som Nextcloud, Keycloak eller GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: sv
sourceHash: "442892003ed3dd89"
---

# OAuth för Hub

Hub fungerar med alla vanliga OAuth2-leverantörer. Inställningarna är miljövariabler i `hub/.env`, bredvid Hub-tjänsten. Installationen beskrivs i [Hub](/sv/docs/hub).

## Variabler

| Variabel | Betydelse | Krävs |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | Klient-ID för OAuth2 | Ja |
| `HUB_OAUTH_CLIENT_SECRET` | Klienthemlighet för OAuth2 | Ja |
| `HUB_OAUTH_AUTHORIZE_URL` | Leverantörens slutpunkt för auktorisering | Ja |
| `HUB_OAUTH_TOKEN_URL` | Leverantörens slutpunkt för token | Ja |
| `HUB_OAUTH_USERINFO_URL` | Leverantörens slutpunkt för användaruppgifter | Ja |
| `HUB_OAUTH_USERINFO_PATH` | Punktsökväg till användarnamnet i JSON-svaret med användaruppgifter | Ja |
| `HUB_OAUTH_REDIRECT_URI` | Egen URL för återanrop, beräknas när den är tom | Nej |
| `HUB_OAUTH_SCOPES` | Extra scopes, åtskilda med mellanslag | Nej |
| `HUB_SESSION_SECRET` | Hexsträng för att signera sessionscookies, minst 32 byte | Rekommenderas |
| `HUB_ALLOWED_GROUPS` | Grupper vars medlemmar får logga in, åtskilda med kommatecken; `*` ensamt betyder alla | Ja |
| `HUB_OAUTH_GROUPS_PATH` | Punktsökväg till grupperna i JSON-svaret med användaruppgifter, som standard `groups` bredvid användarnamnet | Nej |
| `HUB_ADMIN_USERS` | Administratörernas användarnamn, åtskilda med kommatecken | Nej |

Sökvägen till användaruppgifterna är en punktseparerad väg in i JSON-svaret. För `{"ocs":{"data":{"id":"alice"}}}` använder du `ocs.data.id`.

## Inställningar per leverantör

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

Det räcker inte att logga in hos leverantören. Hub släpper bara in en användare när en av användarens grupper finns i `HUB_ALLOWED_GROUPS`. Grupperna läses ur svaret med användaruppgifter, som standard ur fältet `groups` bredvid användarnamnet. Utan `HUB_ALLOWED_GROUPS` avvisas varje inloggning. Värdet `*` ensamt släpper in alla som kan logga in hos leverantören.

GitHub skickar inga grupper i det här svaret, så gruppnamn fungerar inte med GitHub, och `*` släpper in alla GitHub-konton. Använd en leverantör som skickar grupper när åtkomsten måste begränsas.

En inloggning gäller i högst 24 timmar. Den upphör tidigare vid utloggning, med `sudo renet hub signout <username>` eller `--all`, eller när Hub startas om med ändrade inloggningsinställningar. Ingen annan omstart loggar ut någon.

Att ta bort en användare hos leverantören får verkan vid nästa inloggning. [Drift av Hub](/sv/docs/hub-operations) visar hur du avslutar åtkomsten direkt.

Ange först `HUB_ALLOWED_GROUPS` i `hub/.env` och uppdatera sedan agenten med `rdc machine setup <machine>`.

## Relaterat

- [Hub](/sv/docs/hub)
- [Konfiguration av Hub](/sv/docs/hub-configuration)
- [Drift av Hub](/sv/docs/hub-operations)
