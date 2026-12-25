---
title: "PCI-DSS-Konformität"
description: "Wie die Verschlüsselung, die Isolation pro Repository und das Audit-Log von Rediacc den Anforderungen von PCI DSS entsprechen."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: de
sourceHash: "9b62d022863d0938"
sourceCommit: "21963d4f18e02ccb192010cbfe0da54c7bfd291c"
---

PCI DSS v4.0.1 gilt für jede Organisation, die Karteninhaberdaten speichert, verarbeitet oder überträgt. Referenz: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc ist Infrastruktur-Tooling und kein PCI-zertifizierter Dienst. Seine Repository-Isolation und Verschlüsselung können die Systeme eingrenzen, die Karteninhaberdaten halten. Abgrenzung, Nachweise und Bewertung bleiben die Arbeit der Organisation mit ihrem Assessor.

## Zuordnung der Anforderungen

| Anforderung | Rediacc-Fähigkeit |
|-------------|--------------------|
| Req 1, Netzwerksicherheitskontrollen | Jedes Repository läuft in einem eigenen Docker-Daemon und Netzwerk, und Container verschiedener Repositories kommunizieren nicht miteinander. |
| Req 2, sichere Konfigurationen | Rediaccfile-Lifecycle-Hooks machen die Konfiguration reproduzierbar. Verschlüsselungs-Credentials sind zufällig erzeugt. |
| Req 3, gespeicherte Kontodaten schützen | Jedes Repository ist im Ruhezustand mit einem eigenen Schlüssel verschlüsselt. |
| Req 4, Daten bei der Übertragung schützen | Remote-Vorgänge laufen über SSH, und Backups übertragen verschlüsselte Volumes. |
| Req 6, sichere Entwicklung | Ein Fork liefert eine Testumgebung ohne Verbindung zur Produktion. Ein Fork enthält weiterhin Produktionsdaten, bereinigen Sie ihn also oder behandeln Sie ihn als im Geltungsbereich. |
| Req 7, Zugriff beschränken | Der Zugriff auf ein Repository gewährt keinen Zugriff auf ein anderes. SSH-Schlüssel-Authentifizierung. |
| Req 8, identifizieren und authentifizieren | SSH-Schlüssel, API-Token mit Scope und IP-Bindung, optionale Zwei-Faktor-Authentifizierung. |
| Req 9, physischer Zugang | Der Kunde kontrolliert die Maschinen. Verschlüsselte Volumes sind ohne die Credentials nicht lesbar. |
| Req 10, protokollieren und überwachen | Das Audit-Log hält Authentifizierung, API-Token, Config-Store, Lizenzierung und Maschinenvorgänge fest, filterbar nach Benutzer, Team, Typ und Datum, mit JSON-Export. |
| Req 12.8, Drittanbieter | Rediacc verarbeitet keine Repository-Daten, ausgenommen gehostete Backups, die es verschlüsselt speichert, und das, was [der gehostete Befehlsdienst](/de/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) und der KI-Chat lesen, wenn die Organisation sie nutzt. |

## Netzwerksegmentierung

Isolation ist für jedes Repository die Voreinstellung, kein Satz von Firewall-Regeln, den man pflegen muss. Ein Repository für die Zahlungsabwicklung hat einen eigenen Docker-Daemon und ein eigenes Netzwerk, getrennt von anderen Anwendungen auf derselben Maschine.

Ob diese Segmentierung Req 1 für eine bestimmte Umgebung mit Karteninhaberdaten erfüllt, entscheidet der Assessor. Kontrollen auf Host-Ebene, die Firewall der Maschine selbst und der Zugriff auf die Maschine liegen außerhalb der Repository-Grenze.

## Geltungsbereich

Self-Hosting kann den Geltungsbereich auf folgende Weise verkleinern:

- Kein Cloud-Anbieter sitzt im Fluss der Karteninhaberdaten durch Rediacc.
- Verschlüsselungs-Credentials werden in der Config des Kunden aufbewahrt.
- Der Kunde verantwortet die physische Sicherheit.

Der Account-Dienst von Rediacc verarbeitet Konto- und Lizenzdaten, keine Repository-Inhalte. Halten Sie Karteninhaberdaten aus Config-Store-Einträgen, Repository-Namen und Tags heraus.

## Verwandte Themen

- [Compliance-Übersicht](/de/docs/legal-overview)
- [Architektur](/de/docs/architecture)
- [Kontosicherheit](/de/docs/account-security)
