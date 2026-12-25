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
sourceHash: "442892003ed3dd89"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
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
| `HUB_ALLOWED_GROUPS` | Gruppen, deren Mitglieder sich anmelden dürfen, durch Kommas getrennt; `*` allein für alle | Ja |
| `HUB_OAUTH_GROUPS_PATH` | Punkt-Pfad zu den Gruppen im Userinfo-JSON, standardmäßig `groups` neben dem Benutzernamen | Nein |
| `HUB_ADMIN_USERS` | Benutzernamen der Administratoren, durch Kommas getrennt | Nein |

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

Die Anmeldung beim Anbieter reicht nicht aus. Der Hub lässt einen Benutzer nur herein, wenn eine seiner Gruppen in `HUB_ALLOWED_GROUPS` steht. Er liest die Gruppen aus der Userinfo-Antwort, standardmäßig aus dem Feld `groups` neben dem Benutzernamen. Ohne `HUB_ALLOWED_GROUPS` wird jede Anmeldung abgelehnt. Der Wert `*` allein lässt alle herein, die sich beim Anbieter anmelden können.

GitHub sendet in dieser Antwort keine Gruppen, daher funktionieren Gruppennamen damit nicht, und `*` lässt jedes GitHub-Konto herein. Verwenden Sie einen Anbieter, der Gruppen sendet, wenn der Zugriff beschränkt werden muss.

Eine Anmeldung gilt höchstens 24 Stunden. Sie endet früher beim Abmelden, mit `sudo renet hub signout <username>` oder `--all`, oder wenn der Hub mit geänderten Anmeldeeinstellungen neu startet. Jeder andere Neustart meldet niemanden ab.

Das Entfernen eines Benutzers beim Anbieter wirkt erst bei der nächsten Anmeldung. [Hub-Betrieb](/de/docs/hub-operations) zeigt, wie Sie den Zugriff sofort beenden.

Setzen Sie zuerst `HUB_ALLOWED_GROUPS` in `hub/.env` und aktualisieren Sie dann den Agenten mit `rdc machine setup <machine>`.

## Verwandte Themen

- [Hub](/de/docs/hub)
- [Hub-Konfiguration](/de/docs/hub-configuration)
- [Hub-Betrieb](/de/docs/hub-operations)
