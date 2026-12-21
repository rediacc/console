---
title: Kontoverwaltung
description: Organisationen, Mitglieder, Rollen und Teams in Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: de
sourceHash: "39ff740996bdce8e"
sourceCommit: "b3d6b3f8bfa933a32380980c2750bb31bb002406"
---

# Kontoverwaltung

Mit der Registrierung entsteht automatisch eine Organisation. Sie ist der oberste Container für Maschinen, Repositories, Abonnements und die Personen, die zur Mitarbeit eingeladen wurden. Pro Konto gibt es genau eine Organisation, und jedes Team und jede Ressource gehört zu ihr. Pläne, Abrechnung und Lizenzierung behandelt [Abonnement & Lizenzierung](/de/docs/subscription-licensing).

![Registration Flow](/img/account-registration-flow.svg)

## Organisationen

Jede Organisation hat einen eindeutigen Namen, der standardmäßig der E-Mail-Adresse des Eigentümers entspricht, ein Abonnement und ein Standardteam, dem jedes Mitglied automatisch beitritt. Neue Konten starten eine 14-tägige Testphase. Die bei der Registrierung gewählte Datenregion ist dauerhaft, das Regions-Badge im Portal zeigt sie an. Siehe [Datenregionen](/de/docs/data-regions). Konten im Edge-Kanal zeigen in der Seitenleiste ein Edge-Badge. Siehe [Release-Kanäle](/de/docs/release-channels).

## Plangrenzen

Jeder Plan legt fest, wie viele Floating-Lizenzen ein Abonnement enthält und welche Grenzen sich daraus ergeben. Eine Floating-Lizenz aktiviert jeweils eine Maschine. Wie eine Maschine gezählt wird, steht unter [Maschinen-Slots und Cluster](/de/docs/subscription-licensing-slots).

| Plan | Floating-Lizenzen | Maschinen pro Lizenz | Repository-Größe (GB) | Setups pro Monat | Benutzer | Repositories | CPUs pro Maschine | Monatspreis pro Lizenz (USD) |
|---|---|---|---|---|---|---|---|---|
| Kostenlose Lizenz | 1 | 1 | 3 | 0 | 1 | 1 | 16 | Kostenlos |
| Kostenlos | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | Kostenlos |
| Professional | 1 bis {{limit:PROFESSIONAL.floatingMax}} | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | 1 bis {{limit:BUSINESS.floatingMax}} | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | Ohne Limit | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | ab {{limit:ENTERPRISE.floatingMin}} | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | Ohne Limit | Ohne Limit | Ohne Limit | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

Repository-Größe und Setups pro Monat sind bei Enterprise Standardwerte, die ein Enterprise-Angebot erhöhen kann.

## Mitglieder und Rollen

![Role Hierarchy](/img/account-role-hierarchy.svg)

| Rolle | Berechtigungen |
|---|---|
| Owner | Volle Kontrolle: Abrechnung, Eigentumsübertragung, alle Mitglieder und Teams |
| Admin | Mitglieder einladen und entfernen, Teams verwalten, API-Token widerrufen |
| Member | Organisationsdaten einsehen, API-Token erstellen, zugewiesene Teams nutzen |

Nur der Owner verwaltet die Abrechnung: einen Plan starten, die Zahlungsmethode ändern, upgraden oder kündigen. Mit der Kündigung fällt das Konto auf den kostenlosen Tarif zurück.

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
