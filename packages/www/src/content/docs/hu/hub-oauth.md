---
title: "Hub OAuth"
description: "A Hub összekapcsolása OAuth2-szolgáltatóval, például Nextclouddal, Keycloakkal vagy GitHubbal."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: hu
sourceHash: "442892003ed3dd89"
---

# Hub OAuth

A Hub bármely szabványos OAuth2-szolgáltatóval működik. A beállítások a `hub/.env` fájlban lévő környezeti változók, a Hub szolgáltatás mellett. A telepítésről lásd: [Hub](/hu/docs/hub).

## Változók

| Változó | Jelentés | Kötelező |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | OAuth2 kliensazonosító | Igen |
| `HUB_OAUTH_CLIENT_SECRET` | OAuth2 kliens titka | Igen |
| `HUB_OAUTH_AUTHORIZE_URL` | A szolgáltató engedélyezési (authorize) végpontja | Igen |
| `HUB_OAUTH_TOKEN_URL` | A szolgáltató tokenvégpontja | Igen |
| `HUB_OAUTH_USERINFO_URL` | A szolgáltató userinfo végpontja | Igen |
| `HUB_OAUTH_USERINFO_PATH` | Pontokkal tagolt útvonal a felhasználónévhez a userinfo JSON-ban | Igen |
| `HUB_OAUTH_REDIRECT_URI` | A visszahívási URL felülírása, üresen hagyva a rendszer számítja ki | Nem |
| `HUB_OAUTH_SCOPES` | További hatókörök, szóközzel elválasztva | Nem |
| `HUB_SESSION_SECRET` | Hexadecimális karakterlánc a munkamenet-sütik aláírásához, legalább 32 bájt | Ajánlott |
| `HUB_ALLOWED_GROUPS` | Azok a csoportok, amelyek tagjai bejelentkezhetnek, vesszővel elválasztva; a `*` önmagában mindenkit jelent | Igen |
| `HUB_OAUTH_GROUPS_PATH` | Pontokkal tagolt útvonal a csoportokhoz a userinfo JSON-ban, alapértelmezés szerint a felhasználónév melletti `groups` | Nem |
| `HUB_ADMIN_USERS` | A rendszergazdák felhasználónevei, vesszővel elválasztva | Nem |

A userinfo útvonal a JSON-válaszon belüli, pontokkal tagolt útvonal. A `{"ocs":{"data":{"id":"alice"}}}` esetén használja az `ocs.data.id` értéket.

## Szolgáltatói beállítások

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

A szolgáltatónál való bejelentkezés nem elég. A Hub csak akkor enged be egy felhasználót, ha a felhasználó valamelyik csoportja szerepel a `HUB_ALLOWED_GROUPS` változóban. A csoportokat a userinfo válaszból olvassa ki, alapértelmezés szerint a felhasználónév melletti `groups` mezőből. `HUB_ALLOWED_GROUPS` nélkül minden bejelentkezést elutasít. A `*` érték önmagában mindenkit beenged, aki be tud jelentkezni a szolgáltatónál.

A GitHub nem küld csoportokat ebben a válaszban, ezért a csoportnevek nem működnek vele, a `*` pedig minden GitHub-fiókot beenged. Ha a hozzáférést korlátozni kell, használjon olyan szolgáltatót, amely küld csoportokat.

Egy bejelentkezés legfeljebb 24 óráig tart. Korábban ér véget kijelentkezéskor, a `sudo renet hub signout <username>` paranccsal vagy a `--all` kapcsolóval, illetve ha a Hub megváltozott bejelentkezési beállításokkal indul újra. Más újraindítás senkit sem jelentkeztet ki.

Egy felhasználó eltávolítása a szolgáltatónál a következő bejelentkezéskor lép érvénybe. A hozzáférés azonnali megszüntetését [A Hub üzemeltetése](/hu/docs/hub-operations) oldal mutatja be.

Először állítsa be a `HUB_ALLOWED_GROUPS` változót a `hub/.env` fájlban, majd frissítse az ügynököt az `rdc machine setup <machine>` paranccsal.

## Kapcsolódó oldalak

- [Hub](/hu/docs/hub)
- [A Hub konfigurálása](/hu/docs/hub-configuration)
- [A Hub üzemeltetése](/hu/docs/hub-operations)
