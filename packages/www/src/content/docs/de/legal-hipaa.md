---
title: "HIPAA-Konformität"
description: "Wie die Verschlüsselungs- und Isolationsarchitektur von Rediacc den Schutzanforderungen der HIPAA für den Schutz von Gesundheitsinformationen entspricht."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: de
sourceHash: "a1ff1efe4a4013c1"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

Der Health Insurance Portability and Accountability Act (HIPAA) legt US-Standards für den Schutz von Patientengesundheitsinformationen (PHI) fest, die von betroffenen Einrichtungen und deren Geschäftspartnern gehalten werden. Volltext: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc liefert technische Schutzmaßnahmen. Für die HIPAA-Konformität braucht es außerdem Richtlinien, Risikoanalysen, Schulungen und Vereinbarungen, die keine Software bereitstellt.

## Technische Schutzmaßnahmen

| Anforderung | Referenz | Rediacc-Fähigkeit |
|-------------|-----------|--------------------|
| Zugriffskontrolle | 45 CFR 164.312(a) | SSH-Schlüssel-Authentifizierung, API-Token mit Scope und IP-Bindung, Isolation zwischen Repositories. |
| Audit-Kontrollen | 45 CFR 164.312(b) | Das Audit-Log deckt Authentifizierung, API-Token, Config-Store, Lizenzierung und Maschinenvorgänge ab, mit Prüfung pro Benutzer und Team und JSON-Export. |
| Integrität | 45 CFR 164.312(c) | Forks bewahren vor einer Änderung eine Kopie der Originaldaten. `rdc repo admin validate` prüft das verschlüsselte Repository, sein Dateisystem und seine Konfiguration. |
| Verschlüsselung | 45 CFR 164.312(a)(2)(iv) | Jedes Repository ist im Ruhezustand mit einem eigenen Schlüssel verschlüsselt. Der Config-Store wird auf dem Client verschlüsselt. |
| Übertragungssicherheit | 45 CFR 164.312(e) | Remote-Vorgänge laufen über SSH, und Backups übertragen verschlüsselte Volumes. |

## Administrative und physische Schutzmaßnahmen

| Anforderung | Rediacc-Fähigkeit |
|-------------|--------------------|
| Zugriff der Mitarbeiter | API-Token mit Scope und teambasierter Zugriff, wobei Token beim Entfernen aus dem Team widerrufen werden. |
| Sicherheitsvorfälle | Das Audit-Log hält fest, wer bei den abgedeckten Vorgängen was getan hat. Bei kostenpflichtigen Plänen ergänzen Flow-Datensätze und eine Untersuchungs-Zeitleiste Beweise, die Volumen und Ziel zeigen, nicht den Inhalt. Ein HIPAA-spezifischer Bericht wird nicht erzeugt. |
| Notfallplanung | Verschlüsseltes Backup mit mehreren Zielen über `rdc repo push` und `rdc repo pull` sowie Forks für die Wiederherstellung. |
| Anlagen- und Geräteschutz | Der Kunde kontrolliert die Maschinen. Ein nicht eingebundenes Repository ist ein verschlüsseltes Volume, das ohne die Credentials nicht lesbar ist. |

## Business Associate Agreements

Die Rediacc-Software läuft auf der Infrastruktur des Kunden, und Repository-Daten passieren nicht die Systeme von Rediacc. Ein BAA wird typischerweise mit dem Infrastrukturanbieter benötigt, etwa einem Cloud- oder Colocation-Host.

Der optionale Config-Store synchronisiert clientseitig verschlüsselte Configs über die Server von Rediacc, die sie nicht entschlüsseln können. Ob der Account-Dienst von Rediacc ein BAA braucht, hängt davon ab, was die Organisation darin speichert. Halten Sie PHI aus Config-Einträgen, Repository-Namen und Tags heraus und klären Sie die Lage mit einem Rechtsbeistand.

## Entwicklungskopien

Ein Fork eines PHI-Repositorys enthält PHI. Rediaccfile-Hooks `up()` können nach einem Fork eigene Skripte der Organisation ausführen, um PHI und Token zu entfernen. Rediacc anonymisiert Daten nicht selbst, prüfen Sie daher das Ergebnis, bevor Entwickler die Kopie nutzen.

## Verwandte Themen

- [Compliance-Übersicht](/de/docs/legal-overview)
- [Config Storage](/de/docs/config-storage)
- [Sicherheitsmodell](/de/docs/security-model)
