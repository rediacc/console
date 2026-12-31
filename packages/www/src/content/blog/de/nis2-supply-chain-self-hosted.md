---
title: "Artikel 21(2)(d) ist eine Anbieterfrage. Self-Hosting verkürzt die Antwort."
description: "NIS2 Artikel 21(2)(d) bringt jeden Anbieter im Datenpfad ins Lieferantenregister. Laufen Backups und Kopien auf den eigenen Servern des Kunden und bleibt der Schlüssel beim Kunden, wird das Register kürzer und die schwierigen Fragen werden leichter."
author: Rediacc
publishedDate: 2026-05-09
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - supply-chain
  - self-hosted
  - sovereignty
  - compliance
featured: false
language: de
audience: "CISOs und Einkaufsverantwortliche bei wesentlichen oder wichtigen Einrichtungen nach NIS2, die Verträge für Backup, Notfallwiederherstellung oder Auftragsverarbeitung verlängern."
readerProblem: "Jeder SaaS-Anbieter im Datenpfad bringt vier Einträge ins Lieferantenregister, die der Käufer bewerten, überwachen und ersetzen können muss."
benefit: "Backup, Wiederherstellung und Produktionskopien, die auf den eigenen Servern des Kunden laufen, mit dem Schlüssel in der Hand des Kunden. Der Softwareanbieter ist damit ein Lizenzeintrag und kein Auftragsverarbeiter."
proofSource:
  - packages/www/src/content/docs/en/architecture.md
  - packages/www/src/content/docs/en/architecture-config.md
  - packages/www/src/content/docs/en/config-storage.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
  - packages/www/src/content/docs/en/legal-data-sovereignty.md
  - packages/www/src/content/docs/en/ai-agents-safety-audit.md
sourceHash: "73c45bc6de08dde5"
sourceCommit: "ba89aed61ae17a5a809f928bf9a9d4416d45f863"
translatedFrom: en
---

> **Kurzfassung.** NIS2 Artikel 21(2)(d) macht die Anbieter im Datenpfad zur Frage für die Geschäftsleitung, und die meisten Backup-Lösungen bringen gleich vier davon ins Lieferantenregister. Läuft die Datenebene auf den eigenen Servern des Kunden und hält der Kunde den Schlüssel, fällt der Softwareanbieter aus dem Datenpfad heraus, und das Register schrumpft.
>
> - **Für wen:** CISOs und Einkaufsverantwortliche, die Verträge für Backup, Notfallwiederherstellung oder Auftragsverarbeitung neu verhandeln.
> - **Das Problem:** Ein SaaS-Backup-Anbieter bringt seine Anwendung, seine Cloud, seine Schlüsselverwahrung und seine Unterauftragsverarbeiter ins Register, und der Käufer kann nur einen einzigen Vertrag verhandeln.
> - **Das Ergebnis:** Die Anbieterbeziehung wird zu einer Softwarelizenz. Der Serveranbieter bleibt im Register, wie bisher auch.
> - **Eine Zahl:** Im Beispielregister unten wird der Backup-Abschnitt von einem kritischen Anbieter mit vier Unterauftragsverarbeitern zu einem kritischen IaaS-Eintrag und einer nicht kritischen Lizenz.

## Das Problem

2020 wurde bei Blackbaud, einem SaaS-Anbieter für gemeinnützige Organisationen und Schulen, in die Backup-Umgebung eingebrochen. Mehr als 13.000 Kundenorganisationen wurden erst im Nachhinein informiert. Zu den anschließenden Vergleichen gehörten 49,5 Millionen US-Dollar an die Generalstaatsanwälte mehrerer US-Bundesstaaten und eine SEC-Strafe von 3 Millionen US-Dollar wegen irreführender Angaben. Jeder dieser Kunden hatte einen Auftragsverarbeitungsvertrag, viele hatten den SOC-2-Bericht gelesen, und viele führten den Anbieter mit Stufe und Verantwortlichem in einem Risikoregister. Nichts davon hielt die Kettenreaktion auf, weil die Daten auf der Seite des Anbieters lagen.

### Was 21(2)(d) verlangt

Die Richtlinie verlangt von Einrichtungen Maßnahmen, die unter anderem die „Sicherheit der Lieferkette einschließlich sicherheitsbezogener Aspekte der Beziehungen zwischen den einzelnen Einrichtungen und ihren unmittelbaren Anbietern oder Diensteanbietern“ umfassen.

Für einen Käufer zählen zwei Punkte. Erstens liegt die Pflicht bei der Einrichtung, nicht beim Anbieter: ISO 27001 oder SOC 2 eines Anbieters fließen in die Risikobewertung ein, ersetzen sie aber nicht. Zweitens reicht die erwartete Praxis weiter als der Vertrag. Die Durchführungsverordnung (EU) 2024/2690 der Kommission beschreibt ein Register der IKT-Lieferanten, nach Kritikalität eingestuft, auf Risiken für Betrieb und Daten bewertet und in festen Abständen neu bewertet, einschließlich der Lieferanten der Lieferanten. In der Praxis muss jeder Anbieter mit logischem Zugriff auf Produktionsdaten erfasst, bewertet, überwacht und ersetzbar sein. An „ersetzbar“ scheitern die meisten Lösungen.

### Die vier Schichten hinter einem SaaS-Vertrag

Wenn ein SaaS-Backup-Produkt einen Datensatz schreibt, berühren ihn vier Schichten:

1. **Die Anwendung des Anbieters.** Der Code, der die Daten aufnimmt und weiterleitet, betrieben und gepatcht vom Anbieter.
2. **Die Cloud des Anbieters.** Die Hyperscaler-Region oder das Rechenzentrum, in dem sie läuft, oft im Rahmen eines Unterauftragsverarbeitungsvertrags.
3. **Die Schlüsselverwahrung des Anbieters.** Die Schlüssel, die ruhende Daten schützen. Meist hält sie der Anbieter; auch „kundenverwaltete Schlüssel“ liegen oft in einem Cloud-KMS, das die IAM des Anbieters aufrufen kann.
4. **Die Unterauftragsverarbeiter des Anbieters.** CDN-, Observability-, Abrechnungs- und Support-Werkzeuge, die die Daten oder Metadaten darüber transportieren können.

Jede Schicht ist ein Registereintrag mit eigener Vorfallsgeschichte. Wer den SaaS-Vertrag verlängert, verlängert alle vier, und verhandelbar ist nur die erste. Moderne SaaS-Backup-Produkte trennen Schlüssel inzwischen besser und bieten in höheren Tarifen eigene Kundenschlüssel (BYOK) an, aber die vierschichtige Form bleibt dieselbe: Ein Einbruch in irgendeiner Schicht trifft alle Kunden gleichzeitig, weil die Daten aller Kunden auf derselben Seite der Grenze liegen.

## Was sich ändert

Mit Rediacc läuft die Datenebene auf Servern, die der Kunde kontrolliert. Das Kommandozeilenwerkzeug läuft auf der Workstation des Betreibers und erreicht die eigenen Maschinen des Kunden über SSH; die Komponente auf dem Server des Kunden erledigt dort die Arbeit. Um ein Repository zu sichern, wiederherzustellen oder zu kopieren, meldet sich der Betreiber nie bei einer Rediacc-Infrastruktur an. Die Architektur ist unter [Architektur](/de/docs/architecture) beschrieben.

Für das Register folgen daraus drei Dinge:

- **Keine Rediacc-Cloud im Datenpfad.** Backups gehen auf eine zweite Maschine, die der Kunde kontrolliert, oder in einen von Rediacc gehosteten Backup-Speicher, der nur verschlüsselte Daten erhält.
- **Der Schlüssel bleibt beim Kunden.** Die Verschlüsselungs-Zugangsdaten jedes Repositorys liegen in der Konfiguration des Betreibers und werden, wenn das Kommandozeilenwerkzeug wie hier beschrieben verwendet wird, nie in lesbarer Form an Rediacc gesendet ([Konfigurationsdatei](/de/docs/architecture-config)). Es gibt keine Schlüsselhinterlegung, was auch bedeutet, dass Rediacc verlorene Zugangsdaten nicht wiederherstellen kann.
- **Der Konfigurationsspeicher kann die Konfiguration nicht lesen.** Wird die Konfiguration über den Kontoserver synchronisiert, ist sie auf dem Client verschlüsselt, und der Server speichert Daten, die er nicht öffnen kann ([Konfigurationsspeicher](/de/docs/config-storage)).

Für Betreiber, die selbst hosten, ist die Beziehung zu Rediacc eine Softwarelizenz und kein Auftragsverarbeitungsvertrag. Ein SaaS-Anbieter kann kundenverwaltete Schlüssel anbieten; „wir sind nicht im Datenpfad“ kann er nicht anbieten.

## So sieht es aus

Eine beispielhafte Registerzeile, die die Form der Änderung zeigt. Firma, Anbieter und Zahlen sind erfunden: ein Fertigungsbetrieb mit 280 Beschäftigten, eingestuft als wichtige Einrichtung.

| Feld | Vorher: SaaS-Backup |
|---|---|
| Anbieter | Acme Backup SaaS |
| Stufe | Kritisch |
| Verarbeitete Daten | Produktionsdatenbank, personenbezogene Kundendaten, Finanzunterlagen |
| Unterauftragsverarbeiter | AWS (eu-central-1), Datadog, Stripe, Zendesk |
| Schlüsselverwahrung | Vom Anbieter verwaltet (eigene Kundenschlüssel im aktuellen Tarif nicht verfügbar) |
| Exit-Plan | „Datenexport als CSV innerhalb von 30 Tagen nach Kündigung“ |

| Feld | Nachher: selbst gehostet bei einem IaaS-Anbieter |
|---|---|
| Anbieter | (1) [Rediacc](/de/legal-information), Softwarelizenz; (2) der IaaS-Anbieter |
| Stufe | (1) Nicht kritisch, keine Datenebene; (2) Kritisch, Datenebene unter Kontrolle des Kunden |
| Verarbeitete Daten | (1) Keine; (2) Verschlüsselte Volumes, Schlüssel beim Kunden |
| Unterauftragsverarbeiter | (1) Keine bei Self-Hosting; (2) wie im AVV des IaaS-Anbieters aufgeführt |
| Schlüsselverwahrung | Kunde |
| Exit-Plan | `rdc repo pull orders --from-machine backup-1` von der zweiten Maschine oder `rdc backup restore orders@server-1 -m server-1 --as orders-restored` aus einem gespeicherten Snapshot |

Der kritische Eintrag wandert zum IaaS-Anbieter, eine Beziehung, die die meisten Teams ohnehin schon bewerten und für die sie bereits einen AVV haben. Der Softwareanbieter wird zu einem Lizenzeintrag.

## Belege

- **Datenpfad:** Die Workstation, der Server des Kunden und das Backup-Ziel des Kunden sind bei Self-Hosting die einzigen Orte, an die Repository-Daten gelangen ([Architektur](/de/docs/architecture)).
- **Schlüsselverwahrung:** Die Zugangsdaten der Repositories liegen in der Konfiguration des Betreibers; der synchronisierte Konfigurationsspeicher enthält nur clientseitig verschlüsselte Daten ([Konfigurationsspeicher](/de/docs/config-storage)).
- **Zuordnung nach Artikeln:** Was Rediacc für jeden Artikel von NIS2 und DORA abdeckt und was nicht, steht öffentlich unter [NIS2 und DORA](/de/docs/legal-nis2-dora).

## Grenzen

Self-Hosting verändert die Lieferantenliste; es löscht sie nicht.

- **Andere Lieferanten bleiben.** Der Hardware- oder IaaS-Anbieter, der Hypervisor, das Betriebssystem, die Container-Registry und jedes Basis-Image sind weiterhin Registereinträge.
- **Noch keine Zertifizierungen.** Rediacc ist derzeit weder nach ISO 27001 noch nach SOC 2 oder BSI C5 zertifiziert. Das Argument des Datenpfads engt ein, was diese Zertifizierungen abdecken müssten, ersetzt sie aber nicht für einen Käufer, der Zertifikate voraussetzt.
- **GRC bleibt beim Team.** Rediacc führt ein lokales, hash-verkettetes Log der Konfigurationsänderungen, Ablehnungen und Offenlegungen über `rdc`, das `rdc config audit verify` prüft ([Audit-Log](/de/docs/ai-agents-safety-audit)). Ein Lieferantenregister, ein Kontroll-Framework oder eine Nachweissammlung liefert es nicht; diese kommen weiterhin aus einer GRC-Plattform.
- **Die gehosteten Optionen sind eine Wahl.** Teams, die sich für den von Rediacc gehosteten Backup-Speicher oder die gehostete Konsole entscheiden, nehmen Rediacc für diesen Teil als Dienstleister auf. Gehostete Backups bleiben verschlüsselt. Die gehostete Konsole [öffnet Teile der Config](/de/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) und verarbeitet Befehle und ihre Ergebnisse in lesbarer Form, während sie arbeitet.
- **Verlorene Zugangsdaten sind verloren.** Ohne Hinterlegung ist der Kunde selbst für die Sicherung seiner Zugangsdaten verantwortlich.

### Sechs Fragen an jeden Anbieter, der sich „NIS2-ready“ nennt

1. **Wo liegt der Schlüssel für unsere ruhenden Daten?** „In unserem HSM“ oder „in einem KMS, das wir aufrufen können“ macht den Anbieter zu einem Glied der Schlüsselkette.
2. **Wer beim Anbieter könnte unsere Daten technisch lesen, den Vertrag außer Acht gelassen?** Nicht, wer es darf, sondern wer es könnte, bei ausgeschaltetem Audit-Log.
3. **Wird die Wiederherstellung an einer echten Produktionskopie getestet oder an synthetischen Daten?** Letzteres testet die Dateiintegrität, nicht die Wiederherstellung (siehe [kontinuierliche Wirksamkeit](/de/blog/nis2-effectiveness-without-theatre)).
4. **Zeigt der Audit-Trail, ob ein Mensch oder ein KI-Agent gehandelt hat?** Die Aktivität von Agenten wächst schnell, und ein Log, das beides nicht unterscheiden kann, wird als Lücke gelesen.
5. **Welche Unterauftragsverarbeiter haben logischen Zugriff, Metadaten eingeschlossen?** Abrechnungs-, Observability- und Support-Werkzeuge sehen meist Metadaten, und die können Strukturen verraten, selbst wenn die Nutzdaten verschlüsselt sind.
6. **Was passiert mit dem Datenpfad, wenn der Anbieter von einem Käufer außerhalb der EU übernommen wird?** Eine Zusage zum Datenstandort heute ist kein Versprechen für die nächsten drei Jahre.

Ein Anbieter, der vier von sechs Fragen beantwortet und die anderen beiden offen benennt, ist glaubwürdiger als einer, der alle sechs selbstsicher beantwortet.

## Nächster Schritt

Zeichnen Sie die vier Schichten Ihres aktuellen Backup-Anbieters auf, stellen Sie ihm die sechs Fragen und vergleichen Sie das Ergebnis mit der Zuordnung nach Artikeln in [NIS2 und DORA](/de/docs/legal-nis2-dora). Der Datenstandort wird unter [Datensouveränität](/de/docs/legal-data-sovereignty) behandelt, die Kostenseite in [der echten Rechnung](/de/blog/nis2-the-real-bill).
