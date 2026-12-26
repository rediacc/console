---
title: Kontoverwaltung
description: Organisationen, Mitglieder, Rollen und Teams in Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: de
sourceHash: "150de50f3b9d6cab"
sourceCommit: "612c7de65eaa8450b73331c1b75d83ba6e9d26a2"
---

# Kontoverwaltung

Mit der Registrierung entsteht automatisch eine Organisation. Sie ist der oberste Container für Maschinen, Repositories, Abonnements und die Personen, die zur Mitarbeit eingeladen wurden. Pro Konto gibt es genau eine Organisation, und jedes Team und jede Ressource gehört zu ihr. Tarife, Abrechnung und Lizenzierung behandelt [Abonnement & Lizenzierung](/de/docs/subscription-licensing).

![Registration Flow](/img/account-registration-flow.svg)

## Organisationen

Jede Organisation hat einen eindeutigen Namen, der standardmäßig der E-Mail-Adresse des Eigentümers entspricht, ein Abonnement und ein Standardteam, dem jedes Mitglied automatisch beitritt. Neue Konten starten mit dem kostenlosen Tarif. Die bei der Registrierung gewählte Datenregion ist dauerhaft, das Regions-Badge im Portal zeigt sie an. Siehe [Datenregionen](/de/docs/data-regions).

## Plangrenzen

Jeder Tarif legt fest, wie viele Lizenzen ein Abonnement enthält und welche Grenzen sich daraus ergeben. Eine Lizenz deckt bis zu 5 Maschinen ab. Wie eine Maschine gezählt wird, steht unter [Maschinen und Cluster](/de/docs/subscription-licensing-slots).

| Tarif | Lizenzen | Maschinen | Repository-Größe (GB) | Setups pro Monat | Benutzer | Repositories | CPUs pro Maschine |
|---|---|---|---|---|---|---|---|
| Kostenlose Lizenz | 1 | Beliebig viele | 3 | 0 | 1 | 1 | 16 |
| Kostenlos | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 bis {{limit:PROFESSIONAL.floatingMax}} | 5 pro Lizenz | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} pro Lizenz | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 bis {{limit:BUSINESS.floatingMax}} | 5 pro Lizenz | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} pro Lizenz | Ohne Limit | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | ab {{limit:ENTERPRISE.floatingMin}} | 5 pro Lizenz | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} pro Lizenz | Ohne Limit | Ohne Limit | Ohne Limit |

Repository-Größe und Setups pro Monat sind bei Enterprise Standardwerte, die ein Enterprise-Angebot erhöhen kann.

## Mitglieder und Rollen

![Role Hierarchy](/img/account-role-hierarchy.svg)

| Rolle | Berechtigungen |
|---|---|
| Owner | Volle Kontrolle: Abrechnung, Eigentumsübertragung, alle Mitglieder und Teams |
| Admin | Mitglieder einladen und entfernen, Teams verwalten, API-Token widerrufen |
| Member | Organisationsdaten einsehen, API-Token erstellen, zugewiesene Teams nutzen |

Nur der Owner verwaltet die Abrechnung: einen Tarif starten, das Rechnungsprofil ändern, upgraden oder kündigen. Ein gekündigter Tarif läuft bis zum Ende des bereits bezahlten Zeitraums, danach wechselt das Konto in den kostenlosen Tarif. Siehe [Kündigen und widerrufen](/de/docs/subscription-licensing#cancelling-and-withdrawing).

### Mitglied einladen

1. Öffnen Sie im Portal **Organization > Members**.
2. Geben Sie unter **Mitglied einladen** die geschäftliche E-Mail-Adresse ein.
3. Wählen Sie **Einladung senden**. Die Einladung bleibt ausstehend, bis sie angenommen wird.

Ausstehende Einladungen zählen auf das Benutzerlimit des Tarifs. Wird ein Mitglied entfernt, werden seine API-Token und Config-Storage-Token sofort widerrufen.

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
