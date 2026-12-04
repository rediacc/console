---
title: Kontoverwaltung
description: Organisationen, Mitglieder, Rollen und Teams in Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: de
sourceHash: "522f7470f37b4f03"
sourceCommit: "a084c802ff374ed7b66ac79a1a6bf0f82657d717"
---

# Kontoverwaltung

Mit der Registrierung entsteht automatisch eine Organisation. Sie ist der oberste Container für Maschinen, Repositories, Abonnements und die Personen, die zur Mitarbeit eingeladen wurden. Pro Konto gibt es genau eine Organisation, und jedes Team und jede Ressource gehört zu ihr. Pläne, Abrechnung und Lizenzierung behandelt [Abonnement & Lizenzierung](/de/docs/subscription-licensing).

![Registration Flow](/img/account-registration-flow.svg)

## Organisationen

Jede Organisation hat einen eindeutigen Namen, der standardmäßig der E-Mail-Adresse des Eigentümers entspricht, ein Abonnement und ein Standardteam, dem jedes Mitglied automatisch beitritt. Neue Konten starten eine 14-tägige Testphase. Die bei der Registrierung gewählte Datenregion ist dauerhaft, das Regions-Badge im Portal zeigt sie an. Siehe [Datenregionen](/de/docs/data-regions). Konten im Edge-Kanal zeigen in der Seitenleiste ein Edge-Badge. Siehe [Release-Kanäle](/de/docs/release-channels).

## Plangrenzen

Jeder Plan legt fest, wie viele Floating-Lizenzen ein Abonnement enthält und welche Grenzen sich daraus ergeben. Eine Floating-Lizenz aktiviert eine Maschine.

| Plan | Floating-Lizenzen | Maschinen pro Lizenz | Repository-Größe (GB) | Setups pro Monat | Benutzer | Repositories | CPUs pro Maschine | Monatspreis pro Lizenz (USD) |
|---|---|---|---|---|---|---|---|---|
| Free | 1 | 1 | 3 | 0 | 1 | 1 | 16 | Kostenlos |
| Community | 1 | 1 | 10 | 100 | 1 | 5 | 16 | Kostenlos |
| Professional | 1 bis 5 | 1 | 100 | 2000 | 25 | 100 | 32 | $53 |
| Business | 1 bis 39 | 1 | 500 | 5000 | Unbegrenzt | 250 | 64 | $67 |
| Enterprise | ab 40 | 1 | 1024 | 15000 | Unbegrenzt | Unbegrenzt | Unbegrenzt | $86 |

## Mitglieder und Rollen

![Role Hierarchy](/img/account-role-hierarchy.svg)

| Rolle | Berechtigungen |
|---|---|
| Owner | Volle Kontrolle: Abrechnung, Eigentumsübertragung, alle Mitglieder und Teams |
| Admin | Mitglieder einladen und entfernen, Teams verwalten, API-Token widerrufen |
| Member | Organisationsdaten einsehen, API-Token erstellen, zugewiesene Teams nutzen |

Nur der Owner verwaltet die Abrechnung: einen Plan starten, die Zahlungsmethode ändern, upgraden oder kündigen. Mit der Kündigung fällt das Konto auf den kostenlosen Community-Plan zurück.

### Mitglied einladen

1. Öffnen Sie im Portal **Organization > Members**.
2. Wählen Sie **Invite** und geben Sie die geschäftliche E-Mail-Adresse ein.
3. Senden Sie die Einladung. Sie bleibt ausstehend, bis sie angenommen wird.

Ausstehende Einladungen zählen auf das Benutzerlimit des Plans. Wird ein Mitglied entfernt, werden seine API-Token und Config-Storage-Token sofort widerrufen.

## Teams

Teams grenzen Ressourcen innerhalb einer Organisation ab. Jede Organisation startet mit einem Standardteam.

![Team Structure](/img/account-team-structure.svg)

| Teamrolle | Berechtigungen |
|---|---|
| Team Admin | Mitglieder des Teams hinzufügen und entfernen |
| Member | Die Ressourcen des Teams nutzen |

Owner und Admins der Organisation erreichen jedes Team, ohne Mitglied zu sein.

## Verwandte Themen

- [Kontosicherheit & API](/de/docs/account-security)
- [Abonnement & Lizenzierung](/de/docs/subscription-licensing)
- [Delegierungszertifikate](/de/docs/license-chain-delegation)
- [Portal-Hinweise und E-Mail-Benachrichtigungen](/de/docs/portal-notifications)
