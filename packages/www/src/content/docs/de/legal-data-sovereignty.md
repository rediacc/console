---
title: "Datensouveränität"
description: "Wie die selbst gehostete Architektur von Rediacc Anforderungen an Datenresidenz und Souveränität in verschiedenen Rechtsordnungen unterstützt."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: de
sourceHash: "368ad40858af1a1b"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

Viele Länder verlangen, personenbezogene Daten innerhalb der Landesgrenzen zu speichern und zu verarbeiten, oder beschränken Übermittlungen ins Ausland. Repository-Daten in Rediacc bleiben auf Maschinen, die der Kunde wählt, sodass die Platzierung dieser Maschinen in der erforderlichen Rechtsordnung die Daten dort hält. Forks entstehen auf derselben Maschine, und Backups gehen nur an Ziele, die der Kunde konfiguriert.

Diese Seite listet die betroffenen Gesetze auf. Ob eine bestimmte Bereitstellung ein Gesetz erfüllt, hängt davon ab, wo die Maschinen und Backup-Ziele stehen, was der Kunde entscheidet.

## Was Self-Hosting ändert

| Eigenschaft | Gehostetes SaaS | Selbst gehostetes Rediacc |
|----------|-------------|---------------------|
| Speicherort der Repository-Daten | Rechenzentren des Anbieters | Die Maschinen des Kunden |
| Grenzüberschreitende Übermittlung von Repository-Daten | Hängt vom Anbieter ab | Keine, es sei denn, der Kunde wählt ein ausländisches Backup-Ziel |
| Verschlüsselungs-Credentials | Oft vom Anbieter verwaltet | In der lokalen Config des Operators gehalten |
| Staging-Kopien | Können die Kontrolle des Kunden verlassen | Fork auf derselben Maschine |

## Was nicht lokal ist

Der Rediacc-Account-Dienst (Portal, Lizenzierung, Audit-Log, optionaler Config-Store) wird von Rediacc in der bei der Registrierung gewählten Region gehostet. Er hält Kontodaten und verschlüsselte Config-Blobs, keine Repository-Daten. Siehe [Datenregionen](/de/docs/data-regions) dazu, wo jede Datenart liegt und welche Platzierungen garantiert oder nach bestem Bemühen gelten.

## Rechtsordnungen

Jeder Eintrag nennt das Gesetz und die Art von Regel, die Self-Hosting adressiert. Prüfen Sie den aktuellen Wortlaut, bevor Sie sich darauf verlassen.

| Rechtsordnung | Gesetz | Relevante Regel |
|--------------|-----|---------------|
| Europäische Union | [DSGVO](https://gdpr-info.eu/) | Übermittlungen außerhalb der EU/des EWR brauchen einen Übermittlungsmechanismus. Siehe [DSGVO-Konformität](/de/docs/legal-gdpr). |
| China | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Grenzüberschreitende Übermittlungen können eine Sicherheitsbewertung erfordern. |
| Brasilien | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Sicherheitsmaßnahmen und beschränkte internationale Übermittlungen. |
| Indien | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | Übermittlungen können auf gelistete Länder beschränkt sein. |
| Türkei | [KVKK](https://kvkk.gov.tr/en/) | Internationale Übermittlungen sind beschränkt. |
| Südkorea | [PIPA](https://www.pipc.go.kr/eng/index.do) | Verschlüsselung personenbezogener Daten bei Speicherung und Übertragung. |
| Japan | [APPI](https://www.ppc.go.jp/en/legal/) | Übermittlungen brauchen beim Empfänger angemessenen Schutz. |
| Australien | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 zur Offenlegung im Ausland und APP 11 zur Sicherheit. |
| Vereinigte Arabische Emirate | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Sicherheitsmaßnahmen und beschränkte Übermittlungen. |
| Saudi-Arabien | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Übermittlungsbeschränkungen und Erwartungen an die Lokalisierung. |
| Singapur | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Angemessene Sicherheit und Übermittlungsgrenzen. |
| Russland | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Personenbezogene Daten russischer Bürger werden auf Servern in Russland gespeichert. |

Für Gesetze, die Verschlüsselung oder Sicherheitsmaßnahmen verlangen, sind die Verschlüsselung im Ruhezustand pro Repository und die Isolation pro Repository die technischen Maßnahmen, die Rediacc bietet.

## Daten in der Rechtsordnung halten

1. Betreiben Sie die Maschinen im erforderlichen Land oder in der erforderlichen Region.
2. Richten Sie Backup-Ziele auf Speicher in derselben Rechtsordnung. Siehe [Backup-Ziele](/de/docs/backup-destinations).
3. Wählen Sie die Konto-Region, die zur rechtlichen Anforderung passt. Die Wahl ist dauerhaft.

## Verwandte Themen

- [Compliance-Übersicht](/de/docs/legal-overview)
- [Datenregionen](/de/docs/data-regions)
- [DSGVO-Konformität](/de/docs/legal-gdpr)
