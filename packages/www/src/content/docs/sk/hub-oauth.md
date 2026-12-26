---
title: "Hub OAuth"
description: "Pripojte Hub k poskytovateľovi OAuth2, napríklad Nextcloud, Keycloak alebo GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: sk
sourceHash: "442892003ed3dd89"
---

# Hub OAuth

Hub funguje s ľubovoľným štandardným poskytovateľom OAuth2. Nastavenia sú premenné prostredia v `hub/.env` vedľa služby Hub. Návod na inštaláciu nájdete v časti [Hub](/sk/docs/hub).

## Premenné

| Premenná | Význam | Povinná |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | ID klienta OAuth2 | Áno |
| `HUB_OAUTH_CLIENT_SECRET` | Tajný kľúč klienta OAuth2 | Áno |
| `HUB_OAUTH_AUTHORIZE_URL` | Autorizačný endpoint poskytovateľa | Áno |
| `HUB_OAUTH_TOKEN_URL` | Endpoint poskytovateľa na vydanie tokenu | Áno |
| `HUB_OAUTH_USERINFO_URL` | Endpoint userinfo poskytovateľa | Áno |
| `HUB_OAUTH_USERINFO_PATH` | Cesta (s bodkami) k menu používateľa v JSON odpovedi userinfo | Áno |
| `HUB_OAUTH_REDIRECT_URI` | Vlastná adresa spätného volania; ak je prázdna, vypočíta sa | Nie |
| `HUB_OAUTH_SCOPES` | Ďalšie rozsahy oprávnení oddelené medzerami | Nie |
| `HUB_SESSION_SECRET` | Hexadecimálny reťazec na podpisovanie cookies relácie, 32 bajtov alebo viac | Odporúčaná |
| `HUB_ALLOWED_GROUPS` | Skupiny, ktorých členovia sa môžu prihlásiť, oddelené čiarkami; samotné `*` znamená každého | Áno |
| `HUB_OAUTH_GROUPS_PATH` | Cesta (s bodkami) k skupinám v JSON odpovedi userinfo, predvolene `groups` vedľa mena používateľa | Nie |
| `HUB_ADMIN_USERS` | Používateľské mená správcov oddelené čiarkami | Nie |

Cesta userinfo je cesta do odpovede JSON s časťami oddelenými bodkami. Pre `{"ocs":{"data":{"id":"alice"}}}` použite `ocs.data.id`.

## Nastavenia poskytovateľov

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

Prihlásenie u poskytovateľa nestačí. Hub pustí používateľa dnu iba vtedy, keď je niektorá z jeho skupín uvedená v `HUB_ALLOWED_GROUPS`. Skupiny číta z odpovede userinfo, predvolene z poľa `groups` vedľa mena používateľa. Bez `HUB_ALLOWED_GROUPS` sa každé prihlásenie odmietne. Samotná hodnota `*` pustí dnu každého, kto sa dokáže prihlásiť u poskytovateľa.

GitHub v tejto odpovedi neposiela skupiny, takže názvy skupín s ním nefungujú a `*` pustí dnu každý účet GitHub. Ak treba prístup obmedziť, použite poskytovateľa, ktorý skupiny posiela.

Prihlásenie trvá najviac 24 hodín. Skôr sa skončí pri odhlásení, príkazom `sudo renet hub signout <username>` alebo s `--all`, alebo keď sa Hub reštartuje so zmenenými nastaveniami prihlasovania. Žiadny iný reštart nikoho neodhlási.

Odstránenie používateľa u poskytovateľa sa prejaví pri ďalšom prihlásení. Ako ukončiť prístup okamžite, opisuje [Prevádzka Hubu](/sk/docs/hub-operations).

Najprv nastavte `HUB_ALLOWED_GROUPS` v súbore `hub/.env` a potom aktualizujte agenta príkazom `rdc machine setup <machine>`.

## Súvisiace

- [Hub](/sk/docs/hub)
- [Konfigurácia Hubu](/sk/docs/hub-configuration)
- [Prevádzka Hubu](/sk/docs/hub-operations)
