---
title: "Hub-OAuth"
description: "Den Hub mit einem OAuth2-Anbieter wie Nextcloud, Keycloak oder GitHub verbinden."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: de
sourceHash: "730579437467ecf3"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Hub-OAuth

Der Hub funktioniert mit jedem standardkonformen OAuth2-Anbieter. Die Einstellungen sind Umgebungsvariablen in `hub/.env`, neben dem Hub-Dienst. Die Einrichtung beschreibt der [Hub](/de/docs/hub).

## Variablen

| Variable | Bedeutung | Erforderlich |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | OAuth2-Client-ID | Ja |
| `HUB_OAUTH_CLIENT_SECRET` | OAuth2-Client-Secret | Ja |
| `HUB_OAUTH_AUTHORIZE_URL` | Authorize-Endpunkt des Anbieters | Ja |
| `HUB_OAUTH_TOKEN_URL` | Token-Endpunkt des Anbieters | Ja |
| `HUB_OAUTH_USERINFO_URL` | Userinfo-Endpunkt des Anbieters | Ja |
| `HUB_OAUTH_USERINFO_PATH` | Punkt-Pfad zum Benutzernamen im Userinfo-JSON | Ja |
| `HUB_OAUTH_REDIRECT_URI` | Überschreibung der Callback-URL, bei leerem Wert berechnet | Nein |
| `HUB_OAUTH_SCOPES` | Zusätzliche Scopes, durch Leerzeichen getrennt | Nein |
| `HUB_SESSION_SECRET` | Hex-String zum Signieren der Sitzungs-Cookies, 32 Bytes oder mehr | Empfohlen |

Der Userinfo-Pfad ist ein durch Punkte getrennter Pfad in die JSON-Antwort. Für `{"ocs":{"data":{"id":"alice"}}}` verwenden Sie `ocs.data.id`.

## Einstellungen der Anbieter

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

Jeder Benutzer, der sich beim konfigurierten Anbieter authentifizieren kann, kann eine Umgebung öffnen. Beschränken Sie den Zugriff beim Anbieter, zum Beispiel mit einer eigenen OAuth-Anwendung oder einer Gruppenrichtlinie.

## Verwandte Themen

- [Hub](/de/docs/hub)
- [Hub-Konfiguration](/de/docs/hub-configuration)
- [Hub-Betrieb](/de/docs/hub-operations)
