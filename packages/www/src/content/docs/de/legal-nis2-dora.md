---
title: "NIS2 und DORA"
description: "Wie Rediacc die Anforderungen der EU-Cybersicherheitsrichtlinie NIS2 und der digitalen operationalen Resilienz nach DORA adressiert."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: de
sourceHash: "a0e6498565264559"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

NIS2 und DORA legen Anforderungen an Cybersicherheit und operationale Resilienz für kritische Sektoren und den EU-Finanzsektor fest. Rediacc liefert technische Kontrollen und Vorfallbeweise. Die Einstufung als wesentliche Einrichtung, Risikobewertungen und Meldungen bleiben bei der Organisation.

## NIS2

Die [Richtlinie (EU) 2022/2555](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) betrifft „wesentliche“ und „wichtige“ Einrichtungen.

| Anforderung | Rediacc-Fähigkeit |
|-------------|--------------------|
| Risikomanagement (Art. 21) | Verschlüsselung im Ruhezustand pro Repository, Isolation pro Repository, Maschinenzugriff nur per SSH, Audit-Log. |
| Bewältigung von Vorfällen (Art. 21 Abs. 2 Buchst. b) | Bei kostenpflichtigen Tarifen Netzwerk-Flow-Datensätze pro Repository auf einer pro Repository gewählten Stufe und eine Untersuchungs-Zeitleiste. Flow-Datensätze zeigen Volumen und Ziel, nicht den Inhalt. |
| Aufrechterhaltung des Betriebs (Art. 21 Abs. 2 Buchst. c) | `rdc repo push` und `rdc repo pull` an verschlüsselte Backup-Ziele sowie Forks für das Zurückrollen. |
| Lieferkette (Art. 21 Abs. 2 Buchst. d) | Repository-Daten bleiben auf den Maschinen des Kunden, ausgenommen gehostete Backups und das, was [der gehostete Befehlsdienst](/de/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) und der KI-Chat lesen. Gehostete Backups werden verschlüsselt bei Cloudflare, einem US-Unternehmen, gespeichert. Der Account-Dienst von Rediacc bleibt ein Lieferant, es sei denn, der Kunde betreibt ihn selbst. Mit Rediacc AI ist Anthropic ein weiterer Lieferant in der Kette. |
| Netzwerksicherheit (Art. 21 Abs. 2 Buchst. e) | Ein Docker-Daemon und ein Netzwerk pro Repository. |
| Verschlüsselung (Art. 21 Abs. 2 Buchst. h) | Jedes Repository im Ruhezustand mit eigenem Schlüssel verschlüsselt. Config-Store auf dem Client verschlüsselt. |
| Zugriffskontrolle (Art. 21 Abs. 2 Buchst. i) | SSH-Schlüssel, API-Token mit Scope und IP-Bindung, optionale Zwei-Faktor-Authentifizierung. |
| Meldung von Vorfällen (Art. 23) | Das Erklären eines Vorfalls startet die Uhren für 24 Stunden und 72 Stunden. Der Monat für den Abschlussbericht zählt ab der Meldung. |

### Meldung von Vorfällen

Declare incident hält den Zeitpunkt der Kenntnis fest und lässt von dort drei Uhren laufen: 24 Stunden für die Frühwarnung, 72 Stunden für die Meldung und einen Kalendermonat nach der Meldung für den Abschlussbericht. Jede Stufe wird als signierter Bericht in PDF, JSON und STIX 2.1 vorbereitet, mit einer Feldzuordnung zur Richtlinie.

Ob ein Vorfall erheblich ist und was an das CSIRT oder die zuständige Behörde gesendet wird, bleibt Einschätzung und Meldung des Kunden. Siehe [Reaktion auf Vorfälle](/de/docs/incident-response) und [Vorfallberichte](/de/docs/incident-reports).

## DORA

Die [Verordnung (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) betrifft Banken, Versicherer, Wertpapierfirmen und Anbieter von Kryptowerten.

| Anforderung | Rediacc-Fähigkeit |
|-------------|--------------------|
| IKT-Risikomanagement (Art. 6) | Verschlüsselung, Isolation, Audit-Log und Backup als technische Kontrollschicht. |
| Schutz (Art. 9) | Verschlüsselung im Ruhezustand pro Repository, Isolation pro Repository, Zugriff nur per SSH. |
| Erkennung (Art. 10) | Anomalie-Detektoren lösen bei ungewöhnlichem Datenverkehr gegenüber einer gelernten Basislinie pro Repository eine Sicherheitsmeldung aus. Sie beweisen keine Verletzung und decken nur Repositories mit aktivierter Flow-Erfassung bei einem kostenpflichtigen Tarif ab. Das Audit-Log unterstützt die Prüfung pro Benutzer und Team. |
| Reaktion und Wiederherstellung (Art. 11) | Forks für Rollback und Wiederherstellungstests sowie Backup mit mehreren Zielen. |
| IKT-Drittparteienrisiko (Art. 28-30) | Repository-Daten bleiben auf der Infrastruktur des Instituts, ausgenommen gehostete Backups und das, was der gehostete Befehlsdienst und der KI-Chat lesen. Gehostete Backups werden verschlüsselt bei Cloudflare, einem US-Unternehmen, gespeichert. Die Nutzung des Account-Dienstes von Rediacc muss unter Umständen weiterhin als IKT-Dienst registriert werden. |
| Resilienztests (Art. 24-27) | Gegen einen Fork statt gegen die Produktion testen. |

### Gegen einen Fork testen

1. Forken Sie das Produktions-Repository mit `rdc repo fork`.
2. Führen Sie die Tests gegen den Fork aus.
3. Löschen Sie den Fork mit `rdc repo delete name:tag`.

Der Fork ist eine Kopie auf derselben Maschine, die Produktionsdaten enthält, sodass Zugriffskontrollen und eine etwaige Bereinigung für ihn wie für die Produktion gelten.

## Verwandte Themen

- [Compliance-Übersicht](/de/docs/legal-overview)
- [Backup-Ziele](/de/docs/backup-destinations)
- [Reaktion auf Sicherheitsvorfälle](/de/docs/security-incident-response)
