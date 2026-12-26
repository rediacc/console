---
title: Kontosicherheit & API
description: Anmeldemethoden, API-Token, Sitzungen, das Berechtigungsmodell und die CLI-Authentifizierung.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: de
sourceHash: "a28aac8898e51ee2"
sourceCommit: "20c819c694791599ccb0a976bf9ab52e60e914fe"
---

# Kontosicherheit & API

Rediacc authentifiziert Personen im Portal, Skripte und Agenten über API-Token und die CLI über einen Device-Code-Ablauf. Drei Berechtigungsebenen entscheiden, was jeder von ihnen darf.

## Anmeldemethoden

![Auth Flow](/img/account-auth-flow.svg)

- **Passwort.** E-Mail und Passwort.
- **Magic link.** Ein passwortloser Link per E-Mail, 15 Minuten gültig.
- **Zwei-Faktor-Authentifizierung.** Eine Authenticator-App (TOTP) mit Backup-Codes. Bei aktiver 2FA braucht die Anmeldung das Passwort oder den Magic Link sowie einen 6-stelligen Code.
- **Verknüpfte Konten.** Ein unter **Einstellungen** verknüpftes Google-, GitHub-, Microsoft- oder GitLab-Konto meldet ohne Passwort an. Eine so gestartete Sitzung muss einen lokalen Faktor nachweisen, etwa einen Authenticator-Code, bevor sie Zugangsdaten ändert. Siehe [Single Sign-On und verknüpfte Konten](/de/docs/single-sign-on).

Profil, Passwort und 2FA verwalten Sie unter [Aktivität, Sitzungen und Einstellungen](/de/docs/account-security-activity).

Nachdem die 2FA-Einrichtung die Backup-Codes anzeigt, hält die Schaltfläche `Ich habe meine Codes gespeichert` fest, dass sie aufbewahrt wurden. Die Schaltfläche **Backup-Codes bestätigen** in den Kontoeinstellungen tut dasselbe auch später. Beim erneuten Erzeugen der Codes entfällt die Bestätigung, und die Zeile Backup-Codes sind gespeichert in der Sicherheits-Checkliste folgt ihr. Inhaber und Admins einer Organisation sehen den Zwei-Faktor-Status der Mitglieder unter [Organisationssicherheit](/de/docs/organization-security).

## API-Token

API-Token authentifizieren Maschine-zu-Maschine-Vorgänge wie Lizenzaktivierung und Statusabfragen.

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

1. Öffnen Sie im Portal **Token** und wählen Sie **+ Token erstellen**.
2. Wählen Sie die Scopes und optional ein Team.
3. Kopieren Sie das Token. Der Wert wird nur einmal angezeigt.

Ein Token ist an die IP-Adresse seiner ersten Anfrage gebunden, lässt sich auf ein Team beschränken und wird widerrufen, wenn sein Ersteller die Organisation verlässt.

### Wenn sich die IP-Adresse ändert

Ein Token wird von jeder anderen als seiner eigenen Adresse abgelehnt, zum Beispiel nachdem der Provider eine neue Adresse vergeben hat.

- **Interaktives Terminal mit aktiver 2FA.** Die CLI fragt den 6-stelligen Code ab, verschiebt das Token auf die neue Adresse und wiederholt den Befehl. Backup-Codes werden für einen Wechsel nicht akzeptiert.
- **Skripte und CI.** Der Befehl schlägt fehl und nennt zwei Lösungen: einmal einen beliebigen `rdc`-Befehl in einem interaktiven Terminal ausführen, etwa `rdc auth status`, und den Code eingeben, oder `rdc auth login` ausführen.
- **2FA aus.** Das Token kann nicht wechseln. `rdc auth login` stellt ein neues aus.
- **Falsche Codes.** 5 falsche Codes innerhalb von 15 Minuten sperren den Wechsel, zuerst für 5 Minuten, danach jeweils doppelt so lange, bis zu 1 Stunde. Nach 4 Sperren kann das Token erst nach dem nächsten `rdc auth login` wieder wechseln.

Jeder Wechsel erscheint im Aktivitätsprotokoll des Portals mit alter und neuer Adresse.

## In der CLI anmelden

```bash
rdc auth login
```

Der Befehl gibt einen Code und eine Adresse wie `/account/authorize` aus. Wird der Code im Browser freigegeben, ist die Anmeldung abgeschlossen. Das funktioniert auch auf Maschinen ohne Bildschirm. Für Automatisierung übergeben Sie ein Token mit `rdc auth login --token -` oder setzen `REDIACC_TOKEN`.

[Config Storage](/de/docs/config-storage) nutzt eine eigene Freigabe, die an das angemeldete Konto gebunden ist und nach 10 Minuten abläuft. Das [Sicherheitsmodell](/de/docs/security-model) erklärt, wer was sehen kann.

## Sitzungen

| Sitzung | Lebensdauer | Erneuerung |
|---|---|---|
| Access | 15 Minuten | Automatisch über die Refresh-Sitzung |
| Refresh | 7 Tage | Bei jeder Nutzung rotiert |
| Elevated | 10 Minuten | Erfordert erneute Authentifizierung |

Elevated-Sitzungen schützen sensible Aktionen: Passwort- und E-Mail-Änderungen, 2FA-Einrichtung, Eigentumsübertragungen und destruktive Admin-Aktionen.

## Berechtigungsebenen

![Permission Flow](/img/account-permission-flow.svg)

1. **System role.** Zugriff auf die Systemadministration.
2. **Organization role.** Owner, Admin oder Member.
3. **Team role.** Team Admin oder Member. Owner und Admins der Organisation überspringen die Teamprüfungen.

Eine Anfrage an eine Teamressource muss jede Ebene bestehen, die zutrifft.

## KI-Agenten

`rdc` stuft jeden Aufruf anhand von Umgebungssignalen und der Prozesshierarchie als Mensch oder Agent ein. Agenten erhalten einen reduzierten Berechtigungssatz, und jede Entscheidung wird im lokalen Audit-Log der CLI festgehalten, einer Datei auf dem Rechner, auf dem `rdc` läuft. Das Log prüfen Sie mit `rdc config audit verify`. Die vollständige Matrix steht unter [Sicherheit & Schutzmaßnahmen für KI-Agenten](/de/docs/ai-agents-safety).

## Verwandte Themen

- [Kontoverwaltung](/de/docs/account-management)
- [Aktivität, Sitzungen und Einstellungen](/de/docs/account-security-activity)
- [Single Sign-On und verknüpfte Konten](/de/docs/single-sign-on)
- [Sicherheitsmodell](/de/docs/security-model)
- [Release-Kanäle](/de/docs/release-channels)
