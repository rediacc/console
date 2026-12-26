---
title: "Hub OAuth"
description: "Povežite Hub s ponudnikom OAuth2, kot so Nextcloud, Keycloak ali GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: sl
sourceHash: "442892003ed3dd89"
---

# Hub OAuth

Hub deluje z vsakim standardnim ponudnikom OAuth2. Nastavitve so spremenljivke okolja v `hub/.env`, poleg storitve Hub. Za postavitev glejte [Hub](/sl/docs/hub).

## Spremenljivke

| Spremenljivka | Pomen | Obvezna |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | ID odjemalca OAuth2 | Da |
| `HUB_OAUTH_CLIENT_SECRET` | Skrivnost odjemalca OAuth2 | Da |
| `HUB_OAUTH_AUTHORIZE_URL` | Ponudnikova končna točka za avtorizacijo | Da |
| `HUB_OAUTH_TOKEN_URL` | Ponudnikova končna točka za žetone | Da |
| `HUB_OAUTH_USERINFO_URL` | Ponudnikova končna točka za podatke o uporabniku | Da |
| `HUB_OAUTH_USERINFO_PATH` | Pot s pikami do uporabniškega imena v odgovoru userinfo v obliki JSON | Da |
| `HUB_OAUTH_REDIRECT_URI` | Lasten naslov URL za povratni klic; če je prazen, se izračuna | Ne |
| `HUB_OAUTH_SCOPES` | Dodatni obsegi, ločeni s presledki | Ne |
| `HUB_SESSION_SECRET` | Šestnajstiški niz za podpisovanje sejnih piškotkov, 32 bajtov ali več | Priporočeno |
| `HUB_ALLOWED_GROUPS` | Skupine, katerih člani se smejo prijaviti, ločene z vejicami; samo `*` za vse | Da |
| `HUB_OAUTH_GROUPS_PATH` | Pot s pikami do skupin v odgovoru userinfo v obliki JSON, privzeto `groups` ob uporabniškem imenu | Ne |
| `HUB_ADMIN_USERS` | Uporabniška imena skrbnikov, ločena z vejicami | Ne |

Pot userinfo je s pikami ločena pot v odgovoru JSON. Za `{"ocs":{"data":{"id":"alice"}}}` uporabite `ocs.data.id`.

## Nastavitve ponudnikov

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

Prijava pri ponudniku ne zadošča. Hub uporabnika spusti noter le, če je ena od uporabnikovih skupin navedena v `HUB_ALLOWED_GROUPS`. Skupine prebere iz odgovora userinfo, privzeto iz polja `groups` ob uporabniškem imenu. Brez `HUB_ALLOWED_GROUPS` je zavrnjena vsaka prijava. Vrednost `*` sama zase spusti noter vsakogar, ki se lahko prijavi pri ponudniku.

GitHub v tem odgovoru ne pošilja skupin, zato imena skupin z njim ne delujejo, `*` pa spusti noter vsak račun GitHub. Kadar mora biti dostop omejen, uporabite ponudnika, ki pošilja skupine.

Prijava velja največ 24 ur. Prej se konča ob odjavi, z ukazom `sudo renet hub signout <username>` ali `--all`, ali ko se Hub znova zažene s spremenjenimi nastavitvami prijave. Noben drug ponovni zagon ne odjavi nikogar.

Odstranitev uporabnika pri ponudniku začne veljati ob naslednji prijavi. Stran [Upravljanje Hub](/sl/docs/hub-operations) pokaže, kako dostop končati takoj.

Najprej nastavite `HUB_ALLOWED_GROUPS` v `hub/.env`, nato posodobite agenta z `rdc machine setup <machine>`.

## Povezane strani

- [Hub](/sl/docs/hub)
- [Konfiguracija Hub](/sl/docs/hub-configuration)
- [Upravljanje Hub](/sl/docs/hub-operations)
