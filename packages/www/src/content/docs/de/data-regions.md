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
sourceHash: "5f34880b7a0065fa"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

# Datenregionen

Ein Konto wird in einer Datenregion angelegt, und seine Daten liegen im Speicher dieser Region. Die Wahl ist dauerhaft: Ein Konto kann nicht in eine andere Region umziehen, und einen Migrationsweg gibt es nicht. Die Region sollte sich danach richten, wo die Daten rechtlich liegen müssen, nicht danach, wo heute Server stehen.

## Regionen

| Region | Domain | Standort |
|---|---|---|
| Europa (EU) | `eu.rediacc.cloud` | Europäische Union |
| Vereinigte Staaten (US) | `us.rediacc.cloud` | Östliches Nordamerika |
| Asien-Pazifik | `asia.rediacc.cloud` | Asien-Pazifik |

Der Standort ist eine Cloudflare-Region, keine Rechenzentrumsstadt, und Cloudflare, ein US-Unternehmen, sagt keine Stadt zu.

Das Produkt läuft auf den `rediacc.cloud`-Domains. Dokumentation und Marketing-Website liegen auf `www.rediacc.com`, deren Regionsauswahl bei der Registrierung anhand des Standorts des Besuchers eine Region vorschlägt und bei der Anmeldung nach einem kurzen, abbrechbaren Countdown zur Region des Kontos weiterleitet. Unternehmen mit eigener Bereitstellung nutzen die Option „Enterprise customer?“ der Auswahl. Zur Ermittlung der Region wird nur die Domain der E-Mail-Adresse gesendet, und die Adresse füllt nur die Anmeldeseite vor.

## Was in der Region bleibt

- **Kontodaten:** E-Mail, Name, Organisation, Teammitgliedschaften, Maschinennamen und das Audit-Log. Sie sind bei Cloudflare lesbar.
- **Abrechnungs- und Abonnementdaten:** Tarif, Aktivierungen und Lizenzausstellungen.
- **Verschlüsselte Konfigurations-Blobs:** auf dem Client verschlüsselt, für den Server nicht lesbar.
- **Gehostete Backups:** vor dem Hochladen mit Schlüsseln verschlüsselt, die der Kunde hält.
- **Transaktions-E-Mails:** Passwort-Zurücksetzungen, Magic Links und Benachrichtigungen, gesendet von einem regionalen Endpunkt. Asien-Pazifik nutzt den EU-Endpunkt.

## Was global ist

- **CLI-Release-Artefakte:** öffentliche Binärdateien auf einem globalen CDN.
- **Marketing-Website und Dokumentation:** weltweit von Edge-Standorten ausgeliefert.

## Infrastruktur pro Region

| Komponente | EU | US | Asien-Pazifik |
|---|---|---|---|
| Datenbank | Hinweis Osteuropa | Hinweis Östliches Nordamerika | Hinweis Asien-Pazifik |
| Config-, Backup- und Audit-Speicher | EU-Jurisdiktion (garantiert) | Keine Jurisdiktion (Best Effort) | Keine Jurisdiktion (Best Effort) |
| E-Mail | Frankfurt | Virginia | Frankfurt |

In der EU-Region unterliegt der Speicher für Configs, Backups und das Audit-Protokoll einer garantierten Jurisdiktion, die Cloudflare als harte Einschränkung durchsetzt. Die Platzierung der Datenbank und der Speicher in US und Asien-Pazifik nutzt Standort-Hinweise, die nach bestem Bemühen gelten. Cloudflare garantiert nicht, dass sie in der angegebenen Region laufen.

Cloudflare bleibt ein US-Unternehmen unter US-Recht. Jeder Tarif mit Konto kann den Account-Dienst auch auf einem eigenen Server betreiben: siehe [On-Premise-Installation](/de/docs/on-premise).

Jede Region hat ihre eigene Datenbank und ihren eigenen Speicher, und es gibt keine regionsübergreifenden Abfragen. Drei Datenflüsse gehen darüber hinaus. E-Mails für Asien-Pazifik gehen vom EU-Endpunkt aus. Die Telemetrie aller Regionen geht an einen Endpunkt in der EU. Hat eine Organisation den Text zu Rediacc AI angenommen, gehen ihre Chats durch das weltweite Netzwerk von Cloudflare an Anthropic. Anthropic kann sie in den Vereinigten Staaten, Europa, Asien und Australien verarbeiten und speichert Daten in den Vereinigten Staaten. Der [Auftragsverarbeitungsvertrag](/de/data-processing-agreement) enthält die Einzelheiten.

## Verschlüsselung der Konfiguration

Konfigurations-Blobs werden vor dem Upload auf dem Client verschlüsselt, sodass der Server nur Chiffretext hält. Ein Organisationsschlüssel verschlüsselt jede Config, und jedes Mitglied öffnet sie mit einem Passkey oder Recovery-Code. Der Server hält diesen Schlüssel nie. Siehe [Config Storage](/de/docs/config-storage).

## Für die Compliance-Prüfung

- Ein Benutzerkonto existiert in genau einer Region.
- Jede Region hat eine eigene Datenbank und einen eigenen Storage-Bucket.
- Rediacc speichert den Organisationsschlüssel nur in versiegelter Form und kann ihn nicht öffnen. Der gehostete Befehlsdienst erhält die Schlüssel der Config-Teile, die er öffnet ([welche Teile, und für wie lange](/de/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Verwandte Themen

- [DSGVO-Konformität](/de/docs/legal-gdpr)
- [Datensouveränität](/de/docs/legal-data-sovereignty)
- [Config Storage](/de/docs/config-storage)
- [Kontoverwaltung](/de/docs/account-management)
