---
title: "Hub OAuth"
description: "Povežite Hub s OAuth2 pružateljem kao što su Nextcloud, Keycloak ili GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: hr
sourceHash: "442892003ed3dd89"
---

# Hub OAuth

Hub radi sa svakim standardnim OAuth2 pružateljem. Postavke su varijable okruženja u datoteci `hub/.env`, uz uslugu Hub. Upute za postavljanje potražite na stranici [Hub](/hr/docs/hub).

## Varijable

| Varijabla | Značenje | Obavezno |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | ID OAuth2 klijenta | Da |
| `HUB_OAUTH_CLIENT_SECRET` | Tajna OAuth2 klijenta | Da |
| `HUB_OAUTH_AUTHORIZE_URL` | Krajnja točka pružatelja za autorizaciju | Da |
| `HUB_OAUTH_TOKEN_URL` | Krajnja točka pružatelja za token | Da |
| `HUB_OAUTH_USERINFO_URL` | Krajnja točka pružatelja za podatke o korisniku (userinfo) | Da |
| `HUB_OAUTH_USERINFO_PATH` | Putanja s točkama do korisničkog imena u JSON odgovoru userinfo | Da |
| `HUB_OAUTH_REDIRECT_URI` | Zamjenski URL povratnog poziva; izračunava se ako je prazan | Ne |
| `HUB_OAUTH_SCOPES` | Dodatni opsezi (scopes), odvojeni razmakom | Ne |
| `HUB_SESSION_SECRET` | Heksadecimalni niz za potpisivanje kolačića sesije, 32 bajta ili više | Preporučeno |
| `HUB_ALLOWED_GROUPS` | Grupe čiji se članovi smiju prijaviti, odvojene zarezima; `*` bez drugih vrijednosti znači svi | Da |
| `HUB_OAUTH_GROUPS_PATH` | Putanja s točkama do grupa u JSON odgovoru userinfo, prema zadanim postavkama `groups` uz korisničko ime | Ne |
| `HUB_ADMIN_USERS` | Korisnička imena administratora, odvojena zarezima | Ne |

Putanja userinfo vodi do vrijednosti u JSON odgovoru, a dijelovi su joj odvojeni točkama. Za `{"ocs":{"data":{"id":"alice"}}}` upotrijebite `ocs.data.id`.

## Postavke pružatelja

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

Prijava kod pružatelja nije dovoljna. Hub pušta korisnika unutra samo kada je neka od njegovih grupa navedena u `HUB_ALLOWED_GROUPS`. Grupe čita iz odgovora userinfo, prema zadanim postavkama iz polja `groups` uz korisničko ime. Bez `HUB_ALLOWED_GROUPS` svaka se prijava odbija. Ako je navedena samo vrijednost `*`, Hub pušta svakoga tko se može prijaviti kod pružatelja.

GitHub u tom odgovoru ne šalje grupe, pa nazivi grupa s njim ne rade, a `*` pušta svaki GitHub račun. Ako pristup treba ograničiti, upotrijebite pružatelja koji šalje grupe.

Prijava traje najviše 24 sata. Završava ranije pri odjavi, naredbom `sudo renet hub signout <username>` ili `--all`, ili kad se Hub ponovno pokrene s promijenjenim postavkama prijave. Nijedno drugo ponovno pokretanje nikoga ne odjavljuje.

Uklanjanje korisnika kod pružatelja počinje vrijediti pri sljedećoj prijavi. [Rad s uslugom Hub](/hr/docs/hub-operations) pokazuje kako odmah prekinuti pristup.

Najprije postavite `HUB_ALLOWED_GROUPS` u datoteci `hub/.env`, a zatim ažurirajte agenta naredbom `rdc machine setup <machine>`.

## Povezano

- [Hub](/hr/docs/hub)
- [Konfiguracija usluge Hub](/hr/docs/hub-configuration)
- [Rad s uslugom Hub](/hr/docs/hub-operations)
