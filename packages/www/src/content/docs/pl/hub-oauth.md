---
title: "OAuth w Hub"
description: "Połącz Hub z dostawcą OAuth2, takim jak Nextcloud, Keycloak lub GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: pl
sourceHash: "442892003ed3dd89"
---

# OAuth w Hub

Hub działa z każdym standardowym dostawcą OAuth2. Ustawienia to zmienne środowiskowe w `hub/.env`, obok usługi Hub. Konfigurację opisuje strona [Hub](/pl/docs/hub).

## Zmienne

| Zmienna | Znaczenie | Wymagana |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | Identyfikator klienta OAuth2 | Tak |
| `HUB_OAUTH_CLIENT_SECRET` | Sekret klienta OAuth2 | Tak |
| `HUB_OAUTH_AUTHORIZE_URL` | Punkt końcowy autoryzacji dostawcy | Tak |
| `HUB_OAUTH_TOKEN_URL` | Punkt końcowy tokenów dostawcy | Tak |
| `HUB_OAUTH_USERINFO_URL` | Punkt końcowy userinfo dostawcy | Tak |
| `HUB_OAUTH_USERINFO_PATH` | Ścieżka z kropkami do nazwy użytkownika w JSON z userinfo | Tak |
| `HUB_OAUTH_REDIRECT_URI` | Własny adres zwrotny (callback); gdy pole jest puste, adres jest wyliczany | Nie |
| `HUB_OAUTH_SCOPES` | Dodatkowe zakresy, rozdzielone spacjami | Nie |
| `HUB_SESSION_SECRET` | Ciąg szesnastkowy do podpisywania ciasteczek sesji, co najmniej 32 bajty | Zalecana |
| `HUB_ALLOWED_GROUPS` | Grupy, których członkowie mogą się logować, rozdzielone przecinkami; samo `*` oznacza wszystkich | Tak |
| `HUB_OAUTH_GROUPS_PATH` | Ścieżka z kropkami do grup w JSON z userinfo, domyślnie `groups` obok nazwy użytkownika | Nie |
| `HUB_ADMIN_USERS` | Nazwy użytkowników administratorów, rozdzielone przecinkami | Nie |

Ścieżka userinfo to ścieżka rozdzielona kropkami w odpowiedzi JSON. Dla `{"ocs":{"data":{"id":"alice"}}}` użyj `ocs.data.id`.

## Ustawienia dostawców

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

Samo zalogowanie się u dostawcy nie wystarcza. Hub wpuszcza użytkownika tylko wtedy, gdy jedna z jego grup znajduje się w `HUB_ALLOWED_GROUPS`. Grupy odczytuje z odpowiedzi userinfo, domyślnie z pola `groups` obok nazwy użytkownika. Bez `HUB_ALLOWED_GROUPS` każde logowanie jest odrzucane. Sama wartość `*` wpuszcza każdego, kto może się zalogować u dostawcy.

GitHub nie przesyła w tej odpowiedzi żadnych grup, więc nazwy grup z nim nie działają, a `*` wpuszcza każde konto GitHub. Gdy dostęp musi być ograniczony, użyj dostawcy, który przesyła grupy.

Po zalogowaniu dostęp trwa najwyżej 24 godziny. Kończy się wcześniej po wylogowaniu, po użyciu `sudo renet hub signout <username>` lub `--all` albo gdy Hub zostanie uruchomiony ponownie ze zmienionymi ustawieniami logowania. Żadne inne ponowne uruchomienie nikogo nie wylogowuje.

Usunięcie użytkownika u dostawcy działa od następnego logowania. Jak odebrać dostęp od razu, opisuje strona [Obsługa Hub](/pl/docs/hub-operations).

Najpierw ustaw `HUB_ALLOWED_GROUPS` w `hub/.env`, a potem zaktualizuj agenta poleceniem `rdc machine setup <machine>`.

## Powiązane

- [Hub](/pl/docs/hub)
- [Konfiguracja Hub](/pl/docs/hub-configuration)
- [Obsługa Hub](/pl/docs/hub-operations)
