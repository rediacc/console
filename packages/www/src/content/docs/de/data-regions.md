---
title: "Datenregionen"
description: "Wo Kontodaten gespeichert werden, was pro Region garantiert ist und wie regionale Datenresidenz funktioniert."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: de
sourceHash: "5c388d4b0080063f"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Datenregionen

Ein Konto wird in einer Datenregion angelegt, und alle seine Daten bleiben dort. Die Wahl ist dauerhaft: Ein Konto kann nicht in eine andere Region umziehen, und einen Migrationsweg gibt es nicht. Die Region sollte sich danach richten, wo die Daten rechtlich liegen müssen, nicht danach, wo heute Server stehen.

## Regionen

| Region | Domain | Standort |
|---|---|---|
| Europa (EU) | `eu.rediacc.cloud` | Europäische Union |
| Vereinigte Staaten (US) | `us.rediacc.cloud` | Östliches Nordamerika |
| Asien-Pazifik | `asia.rediacc.cloud` | Asien-Pazifik |

Der Standort ist eine Cloudflare-Region, keine Rechenzentrumsstadt, und Cloudflare sagt keine Stadt zu.

Das Produkt läuft auf den `rediacc.cloud`-Domains. Dokumentation und Marketing-Website liegen auf `www.rediacc.com`, deren Regionsauswahl bei der Registrierung anhand des Standorts des Besuchers eine Region vorschlägt und bei der Anmeldung nach einem kurzen, abbrechbaren Countdown zur Region des Kontos weiterleitet. Unternehmen mit eigener Bereitstellung nutzen die Option „Enterprise customer?“ der Auswahl. Zur Ermittlung der Region wird nur die Domain der E-Mail-Adresse gesendet, und die Adresse füllt nur die Anmeldeseite vor.

## Was in der Region bleibt

- **Kontodaten:** E-Mail, Name, Organisation und Teammitgliedschaften.
- **Abrechnungs- und Abonnementdaten:** Plan, Aktivierungen und Lizenzausstellungen.
- **Verschlüsselte Konfigurations-Blobs:** auf dem Client verschlüsselt, für den Server nicht lesbar.
- **Transaktions-E-Mails:** Passwort-Zurücksetzungen, Magic Links und Benachrichtigungen, gesendet von einem regionalen Endpunkt. Asien-Pazifik nutzt den EU-Endpunkt.

## Was global ist

- **CLI-Release-Artefakte:** öffentliche Binärdateien auf einem globalen CDN.
- **Marketing-Website und Dokumentation:** weltweit von Edge-Standorten ausgeliefert.
- **Zahlungen:** werden von Stripe unter dessen eigener Auftragsverarbeitungsvereinbarung abgewickelt.

## Infrastruktur pro Region

| Komponente | EU | US | Asien-Pazifik |
|---|---|---|---|
| Datenbank | Hinweis Osteuropa | Hinweis Östliches Nordamerika | Hinweis Asien-Pazifik |
| Config Storage | EU-Jurisdiktion (garantiert) | Keine Jurisdiktion (Best Effort) | Keine Jurisdiktion (Best Effort) |
| E-Mail | Frankfurt | Virginia | Frankfurt |

Nur der EU-Config-Storage unterliegt einer garantierten Jurisdiktion, die Cloudflare als harte Einschränkung durchsetzt. Die Platzierung der Datenbank und der Speicher in US und Asien-Pazifik nutzt Standort-Hinweise, die nach bestem Bemühen gelten. Cloudflare garantiert nicht, dass sie in der angegebenen Region laufen.

Jede Region betreibt eine unabhängige Infrastruktur. Es gibt keine regionsübergreifenden Abfragen oder Datenflüsse.

## Verschlüsselung der Konfiguration

Konfigurations-Blobs werden vor dem Upload auf dem Client verschlüsselt, sodass der Server nur Chiffretext hält. Ein Organisationsschlüssel verschlüsselt jede Config, und jedes Mitglied öffnet sie mit einem Passkey oder Recovery-Code. Der Server hält diesen Schlüssel nie. Siehe [Config Storage](/de/docs/config-storage).

## Für die Compliance-Prüfung

- Ein Benutzerkonto existiert in genau einer Region.
- Jede Region hat eine eigene Datenbank und einen eigenen Storage-Bucket.
- Stripe-Webhook-Ereignisse erreichen alle regionalen Worker, aber nur die Region, der der Kundendatensatz gehört, verarbeitet sie.
- Verschlüsselungsschlüssel für die Konfiguration verlassen nie das Client-Gerät.

## Verwandte Themen

- [DSGVO-Konformität](/de/docs/legal-gdpr)
- [Datensouveränität](/de/docs/legal-data-sovereignty)
- [Config Storage](/de/docs/config-storage)
- [Kontoverwaltung](/de/docs/account-management)
