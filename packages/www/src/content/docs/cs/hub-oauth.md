---
title: "OAuth v Hubu"
description: "Připojte Hub k poskytovateli OAuth2, například Nextcloud, Keycloak nebo GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: cs
sourceHash: "442892003ed3dd89"
---

# OAuth v Hubu

Hub funguje s jakýmkoli standardním poskytovatelem OAuth2. Nastavení tvoří proměnné prostředí v souboru `hub/.env` vedle služby Hub. Nastavení Hubu popisuje [Hub](/cs/docs/hub).

## Proměnné

| Proměnná | Význam | Povinná |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | ID klienta OAuth2 | Ano |
| `HUB_OAUTH_CLIENT_SECRET` | Tajný klíč klienta OAuth2 | Ano |
| `HUB_OAUTH_AUTHORIZE_URL` | Autorizační endpoint poskytovatele | Ano |
| `HUB_OAUTH_TOKEN_URL` | Endpoint poskytovatele pro tokeny | Ano |
| `HUB_OAUTH_USERINFO_URL` | Endpoint userinfo poskytovatele | Ano |
| `HUB_OAUTH_USERINFO_PATH` | Tečková cesta k uživatelskému jménu v JSON odpovědi userinfo | Ano |
| `HUB_OAUTH_REDIRECT_URI` | Vlastní URL zpětného volání, když je prázdné, dopočítá se | Ne |
| `HUB_OAUTH_SCOPES` | Další scopes oddělené mezerami | Ne |
| `HUB_SESSION_SECRET` | Hexadecimální řetězec pro podepisování cookies relace, alespoň 32 bajtů | Doporučená |
| `HUB_ALLOWED_GROUPS` | Skupiny, jejichž členové se smějí přihlásit, oddělené čárkami; samotná `*` pro všechny | Ano |
| `HUB_OAUTH_GROUPS_PATH` | Tečková cesta ke skupinám v JSON z userinfo, ve výchozím nastavení `groups` vedle uživatelského jména | Ne |
| `HUB_ADMIN_USERS` | Uživatelská jména správců oddělená čárkami | Ne |

Cesta userinfo je cesta v odpovědi JSON oddělená tečkami. Pro `{"ocs":{"data":{"id":"alice"}}}` použijte `ocs.data.id`.

## Nastavení poskytovatelů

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

Přihlášení u poskytovatele nestačí. Hub uživatele pustí dovnitř jen tehdy, když je některá z jeho skupin v `HUB_ALLOWED_GROUPS`. Skupiny čte z odpovědi userinfo, ve výchozím nastavení z pole `groups` vedle uživatelského jména. Bez `HUB_ALLOWED_GROUPS` je každé přihlášení odmítnuto. Samotná hodnota `*` pustí dovnitř každého, kdo se dokáže přihlásit u poskytovatele.

GitHub v této odpovědi neposílá žádné skupiny, takže názvy skupin s ním nefungují a `*` pustí dovnitř každý účet na GitHubu. Pokud je třeba přístup omezit, použijte poskytovatele, který skupiny posílá.

Přihlášení trvá nejvýše 24 hodin. Dříve skončí při odhlášení, příkazem `sudo renet hub signout <username>` nebo s `--all`, anebo když se Hub restartuje se změněným nastavením přihlašování. Žádný jiný restart nikoho neodhlásí.

Odebrání uživatele u poskytovatele se projeví při dalším přihlášení. Jak ukončit přístup okamžitě, popisuje [Provoz Hubu](/cs/docs/hub-operations).

Nejprve v `hub/.env` nastavte `HUB_ALLOWED_GROUPS` a potom agenta aktualizujte pomocí `rdc machine setup <machine>`.

## Související

- [Hub](/cs/docs/hub)
- [Konfigurace Hubu](/cs/docs/hub-configuration)
- [Provoz Hubu](/cs/docs/hub-operations)
