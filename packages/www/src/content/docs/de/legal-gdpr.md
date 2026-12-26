---
title: "DSGVO-Konformität"
description: "Wie die selbst gehostete Architektur von Rediacc den Anforderungen der DSGVO an Datenschutz und Privatsphäre entspricht."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: de
sourceHash: "4e6639f4d91efa43"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
---

Die Datenschutz-Grundverordnung (DSGVO) regelt, wie personenbezogene Daten von Personen in der EU erhoben, verarbeitet und gespeichert werden. Volltext: [Verordnung (EU) 2016/679](https://gdpr-info.eu/).

Rediacc ist selbst gehostet, daher bleiben Repository-Daten auf den Maschinen des Kunden, und der Kunde entscheidet, was sie enthalten. Diese Seite ordnet die einschlägigen Artikel dem Produktverhalten zu. Die rechtliche Verantwortung bleibt beim Verantwortlichen.

## Zuordnung der Artikel

| Artikel | Anforderung | Rediacc-Fähigkeit |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/), Grundsätze | Datenminimierung, Integrität, Vertraulichkeit | Forks entstehen auf derselben Maschine ohne Netzwerkübertragung. Jedes Repository ist im Ruhezustand mit einem eigenen Schlüssel verschlüsselt. |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/), Löschung | Personenbezogene Daten auf Anfrage löschen | `rdc repo delete` entfernt ein Repository und seine Daten von der Maschine. Zu Backups siehe Löschung unten. |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/), Datenschutz durch Technikgestaltung | Datenschutzfreundliche Voreinstellungen | Die Verschlüsselung ist immer an. Repositories sind voneinander isoliert. Der Config-Store wird auf dem Client verschlüsselt. |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/), Auftragsverarbeiter | Verarbeitung durch Dritte | Forks und Klone bleiben auf den Maschinen des Kunden. Backups gehen an Ziele, die der Kunde wählt; der gehostete Speicher von Rediacc läuft bei Cloudflare, einem US-Unternehmen, und empfängt sie verschlüsselt. Für das, was der gehostete Befehlsdienst und der KI-Chat lesen, ist Rediacc der Auftragsverarbeiter. |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/), Verzeichnis | Verarbeitungsverzeichnis | Das Audit-Log deckt Authentifizierung, API-Token, Config-Store-Vorgänge, Lizenzierung und Maschinenvorgänge ab, mit JSON-Export von der Aktivitätsseite des Portals. |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/), Sicherheit | Angemessene technische Maßnahmen | Verschlüsselung im Ruhezustand, Isolation pro Repository, Maschinenzugriff nur per SSH, API-Token mit Scope und optionale Zwei-Faktor-Authentifizierung. |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/), Meldung von Verletzungen | Meldung binnen 72 Stunden | Vorfall-Uhren zählen 72 Stunden ab Kenntnis, und gestufte Berichte ordnen ihre Felder Art. 33 Abs. 3 zu. |

## Löschung

`rdc repo delete` entfernt das Repository-Volume auf der Maschine. Zwei Dinge überdauern es, wenn man sich nicht darum kümmert:

- **Cloud-Backups** laufen nach ihrem eigenen Zeitplan ab. Mit `--purge-backups` lassen Sie sie früher löschen: Das Löschen beginnt, wenn die im Konto eingestellte Frist für die [verzögerte Zerstörung](/de/docs/backup-restore-retention#delayed-destruction) abgelaufen ist, standardmäßig nach 7 Tagen. Bei einer Frist von 0 beginnt es sofort.
- **Archivierte Config-Einträge.** Der Config-Eintrag eines gelöschten Forks bleibt wiederherstellbar, bis er mit `rdc repo admin archive purge <name>` endgültig entfernt wird, samt seinem Datenträgerschlüssel.

Kopien auf anderen Maschinen, Backups an anderen Zielen und Exporte muss weiterhin der Kunde entfernen.

## Meldung von Verletzungen

Bei kostenpflichtigen Tarifen startet die Reaktion auf Vorfälle die Uhren für 24 Stunden und 72 Stunden, wenn ein Vorfall erklärt wird. Der Monat für den Abschlussbericht zählt ab der Meldung. Netzwerk-Flow-Datensätze für gewählte Repositories sind geplant und auf den von Rediacc gehosteten Konten noch nicht verfügbar. Sie zeigen Volumen und Ziel, nicht den Inhalt. Ob eine Verletzung meldepflichtig ist und was eingereicht wird, bleibt die Einschätzung des Verantwortlichen. Siehe [Vorfallberichte](/de/docs/incident-reports).

## Kopien außerhalb der Produktion

Ein Fork der Produktion trägt Produktionsdaten. Der Rediaccfile-Hook `up()` kann nach einem Fork Bereinigungsskripte ausführen, etwa um personenbezogene Daten aus Datenbanken und Token aus Sitzungen zu entfernen, sodass Entwicklungskopien die Struktur ohne Identitäten enthalten. Rediacc führt solche Skripte nicht automatisch aus, sie sind Sache des Kunden.

## Verantwortlicher und Auftragsverarbeiter

Bei Repository-Daten ist der Kunde Verantwortlicher und Auftragsverarbeiter zugleich. Für das, was [der gehostete Befehlsdienst](/de/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) und der KI-Chat aus Repositories lesen, ist Rediacc der Auftragsverarbeiter. Hat die Organisation den Text zu Rediacc AI angenommen, beantwortet Anthropic Ireland, Limited den Chat als Unterauftragsverarbeiter von Rediacc, und Cloudflare, Inc. leitet ihn weiter. Rediacc betreibt den Account-Dienst, der Kontodaten wie E-Mail-Adressen von Mitgliedern, Lizenzdatensätze und Audit-Ereignisse verarbeitet und Konfigurationen und gehostete Backups hält, die mit Schlüsseln verschlüsselt sind, die der Kunde hält. Der Dienst läuft bei Cloudflare, einem US-Unternehmen, es sei denn, der Kunde betreibt ihn auf einem eigenen Server. Die Wahl der Region ist dauerhaft: siehe [Datenregionen](/de/docs/data-regions).

## Verwandte Themen

- [Compliance-Übersicht](/de/docs/legal-overview)
- [Datensouveränität](/de/docs/legal-data-sovereignty)
- [Config Storage](/de/docs/config-storage)
