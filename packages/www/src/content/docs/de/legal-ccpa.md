---
title: "CCPA-Konformität"
description: "Wie das Self-Hosted-Modell von Rediacc die Anforderungen des California Consumer Privacy Act zum Schutz von Verbraucherdaten erfüllt."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: de
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

Der California Consumer Privacy Act (CCPA) ist ein Landesgesetz, das Verbrauchern in Kalifornien Rechte über ihre persönlichen Daten einräumt, einschließlich des Rechts zu erfahren, welche Daten erhoben werden, des Rechts auf Löschung und des Rechts, dem Verkauf zu widersprechen.

Referenz: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Zuordnung der Verbraucherrechte

CCPA konzentriert sich auf Verbraucherrechte in Bezug auf persönliche Daten. Rediacc ist ein Self-Hosted-Tool, das auf Ihrer Infrastruktur bereitgestellt wird, und kein Drittanbieter-Dienst, der Verbraucherdaten erhebt oder verkauft. Die folgende Tabelle zeigt, wie Rediacc die CCPA-Konformität Ihrer Organisation unterstützt.

| CCPA-Recht | Anforderung | Rediacc-Fähigkeit |
|-----------|-------------|-------------------|
| Auskunftsrecht (1798.100) | Offenlegung der Kategorien und Zwecke erhobener Daten | Audit-Logs verfolgen alle Datenoperationen. Self-Hosted: Ihre Organisation behält die vollständige Übersicht über vorhandene Daten in jedem Repository. |
| Löschungsrecht (1798.105) | Löschung persönlicher Daten des Verbrauchers auf Anfrage | `rdc repo delete` stoppt eine App und entfernt ihr verschlüsseltes Volume nach mindestens 7 Tagen. Um es ohne diese Wartezeit zu löschen, fügt ein Mensch am Terminal `--now` hinzu. Ein gelöschter Fork wird sofort entfernt. [Löschung](/de/docs/legal-gdpr#erasure) nennt die Kopien, die bleiben, bis man sich um sie kümmert. |
| Widerspruchsrecht (1798.120) | Keine Weitergabe oder kein Verkauf persönlicher Daten | Repository-Daten bleiben auf Ihren Servern. Rediacc erhält sie nur als verschlüsselte Backups, wenn Sie den gehosteten Backup-Speicher nutzen, und als das, was der gehostete Befehlsdienst und der KI-Chat lesen, wenn Sie sie nutzen. Rediacc verkauft keine personenbezogenen Daten. Der Config Store wird auf dem Client verschlüsselt, sodass sein Server ihn nicht lesen kann. |
| Datensicherheit (1798.150) | Angemessene Sicherheitsmaßnahmen implementieren | AES-256-Verschlüsselung im Ruhezustand pro Repository, Netzwerkisolation, ausschließlicher SSH-Zugang, isolierte Docker Daemons, Audit-Logging. Der Config Store wird auf dem Client verschlüsselt. |

## Status als Dienstleister

Rediacc hat keinen Zugriff auf die Verbraucherdaten in Ihren Repositories, ausgenommen das, was [der gehostete Befehlsdienst](/de/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) und der KI-Chat lesen, wenn Sie sie nutzen. Ihr IT-Team betreibt Rediacc auf Ihrer eigenen Infrastruktur. Das Unternehmen Rediacc erhält jedoch Kontodaten, Lizenzdaten und Telemetrie, wie die [Datenschutzerklärung](/de/privacy-policy) es beschreibt, sowie verschlüsselte Configs und Backups, wenn Sie seinen gehosteten Speicher nutzen. Die Konsequenzen:

- Ohne den gehosteten Befehlsdienst und den KI-Chat verarbeitet Rediacc die Repository-Daten auf den Maschinen des Kunden nicht
- Für die gehosteten Dienste, etwa Config- und Backup-Speicher, den gehosteten Befehlsdienst und den KI-Chat, gilt der [Auftragsverarbeitungsvertrag](/de/data-processing-agreement)
- Ihre CCPA-Pflichten bestehen zwischen Ihrer Organisation und Ihren Verbrauchern

## Dateninventar

Jedes Rediacc-Repository ist eine diskrete, verschlüsselte Dateneinheit mit einer eindeutigen GUID. Sie können genau inventarisieren, welche Daten wo vorhanden sind:

- `rdc machine status <machine> --repositories` listet alle Repositories auf einer Maschine mit Größe und Mount-Status auf
- Jedes Repository ist auf Dateisystem-, Netzwerk- und Container-Ebene isoliert
- Fork-Beziehungen werden verfolgt, sodass Sie alle Kopien eines Datensatzes identifizieren können

CCPA erfordert Daten-Mapping. Das Repository-Modell von Rediacc bietet genau das: eine GUID pro Datensatz, aufzählbar pro Maschine, mit nachverfolgter Fork-Herkunft.
