---
title: "Hub OAuth"
description: "Prijunkite Hub prie OAuth2 teikėjo, pavyzdžiui, Nextcloud, Keycloak ar GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: lt
sourceHash: "442892003ed3dd89"
---

# Hub OAuth

Hub veikia su bet kuriuo standartiniu OAuth2 teikėju. Nustatymai yra aplinkos kintamieji faile `hub/.env`, šalia Hub paslaugos. Apie sąranką skaitykite puslapyje [Hub](/lt/docs/hub).

## Kintamieji

| Kintamasis | Reikšmė | Privalomas |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | OAuth2 kliento ID | Taip |
| `HUB_OAUTH_CLIENT_SECRET` | OAuth2 kliento slaptoji reikšmė | Taip |
| `HUB_OAUTH_AUTHORIZE_URL` | Teikėjo autorizavimo adresas | Taip |
| `HUB_OAUTH_TOKEN_URL` | Teikėjo žetonų adresas | Taip |
| `HUB_OAUTH_USERINFO_URL` | Teikėjo userinfo adresas | Taip |
| `HUB_OAUTH_USERINFO_PATH` | Taškais atskirtas kelias iki naudotojo vardo userinfo JSON atsakyme | Taip |
| `HUB_OAUTH_REDIRECT_URI` | Atgalinio iškvietimo URL; jei nenurodytas, apskaičiuojamas | Ne |
| `HUB_OAUTH_SCOPES` | Papildomos apimtys, atskirtos tarpais | Ne |
| `HUB_SESSION_SECRET` | Šešioliktainė eilutė seanso slapukams pasirašyti, 32 baitai ar daugiau | Rekomenduojama |
| `HUB_ALLOWED_GROUPS` | Grupės, kurių nariai gali prisijungti, atskirtos kableliais; `*` be kitų reikšmių reiškia visus | Taip |
| `HUB_OAUTH_GROUPS_PATH` | Taškais atskirtas kelias iki grupių userinfo JSON atsakyme, pagal numatytuosius nustatymus `groups` šalia naudotojo vardo | Ne |
| `HUB_ADMIN_USERS` | Administratorių naudotojų vardai, atskirti kableliais | Ne |

Userinfo kelias yra taškais atskirtas kelias JSON atsakyme. Jei atsakymas yra `{"ocs":{"data":{"id":"alice"}}}`, naudokite `ocs.data.id`.

## Teikėjų nustatymai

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

Prisijungti pas teikėją nepakanka. Hub įleidžia naudotoją tik tada, kai viena iš jo grupių yra nurodyta `HUB_ALLOWED_GROUPS`. Grupes jis skaito iš userinfo atsakymo, pagal numatytuosius nustatymus iš lauko `groups` šalia naudotojo vardo. Be `HUB_ALLOWED_GROUPS` atmetamas kiekvienas prisijungimas. Jei nurodyta tik reikšmė `*`, Hub įleidžia visus, kurie gali prisijungti pas teikėją.

GitHub šiame atsakyme grupių nesiunčia, todėl grupių pavadinimai su juo neveikia, o `*` įleidžia bet kurią GitHub paskyrą. Kai prieigą reikia riboti, naudokite teikėją, kuris siunčia grupes.

Prisijungimas galioja daugiausia 24 valandas. Anksčiau jis baigiasi atsijungus, įvykdžius `sudo renet hub signout <username>` arba su `--all`, arba kai Hub paleidžiamas iš naujo su pakeistais prisijungimo nustatymais. Joks kitas paleidimas iš naujo nieko neatjungia.

Naudotojo pašalinimas pas teikėją įsigalioja kito prisijungimo metu. Kaip nutraukti prieigą iš karto, parodyta puslapyje [Hub priežiūra](/lt/docs/hub-operations).

Pirmiausia nustatykite `HUB_ALLOWED_GROUPS` faile `hub/.env`, tada atnaujinkite agentą su `rdc machine setup <machine>`.

## Susiję puslapiai

- [Hub](/lt/docs/hub)
- [Hub konfigūracija](/lt/docs/hub-configuration)
- [Hub priežiūra](/lt/docs/hub-operations)
