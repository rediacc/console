---
title: "Der jährliche Pen-Test ist Compliance-Theater. NIS2 Artikel 21(2)(f) macht das jetzt zum Problem."
description: "NIS2 verlangt Nachweise, dass Sicherheits- und Wiederherstellungsmaßnahmen an der aktuellen Produktion wirken. Eine wöchentliche Übung an einer frischen Produktionskopie macht aus einem jährlichen Test ein Jahr datierter Aufzeichnungen."
author: Rediacc
publishedDate: 2026-05-09T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - sre
  - dr-testing
  - effectiveness
  - incident-reporting
featured: false
language: de
audience: "SRE-Leads, Betriebsleiter und Sicherheitsingenieure bei wesentlichen oder wichtigen Einrichtungen nach NIS2, die Wiederherstellungs- und Patch-Übungen durchführen."
readerProblem: "Prüfer verlangen Nachweise, dass Kontrollen an der aktuellen Produktion wirken, und das Team hat nur einen jährlichen Test gegen ein veraltetes Staging."
benefit: "Eine wöchentliche Übung an einer frischen Kopie der Produktion, mit datierten Aufzeichnungen, die ein Prüfer nachvollziehen kann, durchgeführt von einer einzigen Person."
proofSource:
  - packages/www/src/content/blog/en/i-tested-rediacc-against-the-pocketos-incident.mdx
  - packages/www/src/content/docs/en/backup-restore-verify.md
  - packages/www/src/content/docs/en/portal-runs.md
  - packages/www/src/content/docs/en/incident-reports.md
  - packages/www/src/content/docs/en/ai-agents-safety-audit.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
sourceHash: "7a9927b472b8694a"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
translatedFrom: en
---

> **Kurzfassung.** Die meisten Sicherheitsteams testen die Wiederherstellung einmal im Jahr, und zwar gegen eine Staging-Kopie, die schon seit Monaten nicht mehr wie die Produktion aussieht. NIS2 Artikel 21(2)(f) verlangt jetzt Nachweise, dass Maßnahmen wirksam sind. Eine Übung an einer frischen Kopie der Produktion jede Woche ersetzt diesen einen veralteten Test durch ein Jahr datierter Ergebnisse.
>
> - **Für wen:** SRE-Leads, Betriebsleiter und die Ingenieure, die bei einer wesentlichen oder wichtigen Einrichtung die Übungen durchführen.
> - **Das Problem:** Ein „jährlicher Pen-Test gegen Staging“ zeigt nicht, dass eine Kontrolle an dem System wirkt, das tatsächlich läuft.
> - **Das Ergebnis:** eine wöchentliche Routine, die eine einzige Person durchführen kann: Produktion kopieren, die Änderung testen, die Wiederherstellung belegen, das Ergebnis aufzeichnen, die Kopie löschen.
> - **Eine Zahl:** Ein Produktions-Repository mit 128 GB war in [unserem PocketOS-Test](/de/blog/i-tested-rediacc-against-the-pocketos-incident) von Anfang bis Ende in 7,2 Sekunden kopiert.

## Das Problem

Fragen Sie ein mittelgroßes SRE-Team, wann es zuletzt ein ganzes System (Apps, Datenbanken und Konfigurationen) wiederhergestellt und geprüft hat, ob es funktioniert. Die häufigste Antwort lautet: „bei der Planspielübung letztes Jahr“.

NIS2 Artikel 21(2)(f) verlangt „Konzepte und Verfahren zur Bewertung der Wirksamkeit von Risikomanagementmaßnahmen im Bereich der Cybersicherheit“. Von „jährlich“ steht dort nichts. Artikel 21(2)(e) ergänzt „Sicherheitsmaßnahmen bei Erwerb, Entwicklung und Wartung von Netz- und Informationssystemen, einschließlich Management und Offenlegung von Schwachstellen“. Zusammen gelesen erwarten die beiden Maßnahmen, dass sicherheitsrelevante Änderungen gegen eine Umgebung getestet werden, die wie die aktuelle Produktion aussieht, und dass belegt ist, dass der Test ein Ergebnis geliefert hat.

Artikel 21(2)(c) ergänzt Backup-Management und Wiederherstellung nach einem Notfall. Ein Backup, das nie wiederhergestellt wurde, ist eine Kontrolle, die existiert, aber keine, deren Wirksamkeit gezeigt wurde. Der Unterschied zwischen „wir haben ein Backup“ und „wir haben es letzten Dienstag wiederhergestellt, und das wiederhergestellte System hat einen Smoke-Test bestanden“ ist genau der Unterschied, nach dem ein Prüfer jetzt fragt.

### Warum Staging den Test nicht besteht

Drei Dinge trennen Staging von der Produktion, bis ein Team dagegen testet.

**Datenform.** Die Produktion hat den Long Tail: das Notizfeld mit 8.000 Zeichen, die Altzeile mit einem NULL, den Mandanten, der eine komplette CRM-Historie importiert hat. Eine Stichprobe von 1 % enthält das nicht.

**Größenordnung.** Eine Abfrage, die bei 10.000 Zeilen in 50 ms antwortet, kann bei 12 Millionen 8 Sekunden brauchen. Fehler durch erschöpfte Ressourcen hängen vom Datenvolumen ab.

**Konfigurationsdrift.** In der Produktion sammeln sich Umgebungsvariablen, rotierte Secrets, erneuerte Zertifikate und Feature-Flags, die eigentlich aus sein sollten. Das Staging hält die Konfiguration vom letzten Sommer. Sicherheitslücken stecken genau in diesen Unterschieden.

Ein Patch, der auf Staging besteht, ein sauberer Pen-Test-Bericht gegen Staging und eine erfolgreiche Wiederherstellung von Staging sagen also alle weniger aus, als es scheint.

### Warum Teams sich mit Staging begnügen

Die Werkzeuge, die gegen echte Daten testen, werden pro Test bezahlt. Instant-Recovery-Funktionen von Backup-Anbietern hängen ein Backup für einen Test ein, aber jeder Test wird trotzdem von einer Person geplant und durchgeführt, daher machen die meisten Teams das einmal im Quartal. Datenbankvirtualisierung liefert realistische Datenbankkopien, lässt aber App-Dienste, Konfigurationen und Container-Zustand weg. Maskierungswerkzeuge lösen die Datenschutzseite von Testdaten, nicht die Konfigurationsseite. Eine von Hand gebaute „Wiederherstellung in eine parallele Umgebung“ kostet pro Übung Tage. Wenn jede Übung mit wachsender Umgebung teurer wird, werden Übungen selten, und selten ist nicht kontinuierlich.

## Was sich ändert

Wenn eine Kopie der Produktion Sekunden dauert und kaum Speicher kostet, bis sie sich verändert, ist eine Übung kein Projekt mehr. Die Kopie (Rediacc nennt sie einen Fork) enthält die Daten, Container, Konfiguration und Lifecycle-Hooks des Repositorys, läuft isoliert vom Original und wird gelöscht, wenn die Übung endet. Wie Forks funktionieren, steht im [Tutorial: Forking](/de/docs/tutorial-forking).

Für ein NIS2-Programm folgen daraus drei Dinge:

- **Das getestete System ist die aktuelle Produktion**, Minuten vor dem Test kopiert, und keine Staging-Kopie vom letzten Sommer.
- **Übungen können wöchentlich laufen**, ohne Wartungsfenster, weil das Original weiter bedient, während die Kopie existiert.
- **Zugangsdaten für externe Dienste bleiben aus der Kopie heraus**, wenn sie als Repository-Secrets hinterlegt sind. Eine Übung ruft dann keinen Zahlungsanbieter und kein Mail-Relay mit echten Schlüsseln auf ([Repository-Secrets](/de/docs/repositories-secrets)).

## So sieht es aus

Eine wöchentliche Routine für ein Produktions-Repository, durchgeführt von einer Person. Das Repository heißt hier `orders`.

**1. Produktion kopieren.** Der Tag enthält die ISO-Kalenderwoche, damit die Aufzeichnung für sich selbst spricht.

```bash
rdc repo fork orders --tag drill-2026w19
rdc repo up orders:drill-2026w19
```

**2. Die zu testende Änderung auf der Kopie einspielen.**

```bash
rdc term connect orders:drill-2026w19 -c "apt-get install -y openssl=3.5.5-1"
```

Die Sitzung läuft nur innerhalb der Kopie. Die Isolation zwischen Repositories ist in der [Architektur](/de/docs/architecture) beschrieben.

**3. Den Smoke-Test des Teams gegen die eigene URL der Kopie ausführen.** Dieser Schritt gehört dem Team: Health-Endpunkt, Login, eine echte Transaktion.

**4. Die Wiederherstellung belegen.** Einen Snapshot unter einem Wegwerfnamen wiederherzustellen und zu vergleichen, zeigt, dass sich das Backup öffnen lässt und übereinstimmt:

```bash
rdc backup verify orders --restore-test
rdc backup check orders
```

`--restore-test` stellt den Snapshot unter einem temporären Namen wieder her, vergleicht ihn und löscht die Kopie. `rdc backup check orders` öffnet einen aktuellen Snapshot mit der Passphrase und stellt eine Datei wieder her. Ein Snapshot, der besteht, wird als `proven` markiert ([Backups prüfen und reparieren](/de/docs/backup-restore-verify)).

**5. Aufzeichnen und aufräumen.**

```bash
rdc repo delete orders:drill-2026w19 -y
```

Läuft die Übung über die Webkonsole oder mit `rdc --proxy`, erscheint jeder Schritt mit seinem Ergebnis im [Runs-Verlauf](/de/docs/portal-runs) der Organisation. Fork, Testsitzung, Prüfung und Löschung bilden so eine durchgehende datierte Spur. Zusätzlich werden Konfigurationsänderungen, Ablehnungen und Offenlegungen über `rdc` in eine lokale Logdatei geschrieben, Zeile für Zeile verkettet, die `rdc config audit verify` prüft ([Audit-Log](/de/docs/ai-agents-safety-audit)).

Wer das wöchentlich durchführt, hat am Ende des Jahres 52 datierte Übungsaufzeichnungen statt einer.

### Wenn ein Vorfall eintritt

NIS2 Artikel 23 setzt drei Fristen: eine Frühwarnung innerhalb von 24 Stunden, eine Meldung innerhalb von 72 Stunden und einen Abschlussbericht innerhalb eines Monats nach dieser Meldung. Die Uhr läuft, während das Team noch den Dienst wiederherstellt.

Der übliche Zielkonflikt: wiederherstellen, um Kunden zu bedienen, oder einfrieren, um Beweise zu sichern. Eine Kopie löst diesen Konflikt auf. Forken Sie das kompromittierte Repository, um seinen Zustand für die Analyse festzuhalten, und fahren Sie den Dienst daneben aus dem letzten sauberen Backup hoch.

```bash
rdc repo fork orders --tag forensic-2026-05-09
rdc repo pull orders:serving-2026-05-09 --from offsite
rdc repo up orders:serving-2026-05-09
```

In den kostenpflichtigen Tarifen startet ein erklärter Vorfall die Fristen von 24 Stunden und 72 Stunden, und der Monat für den Abschlussbericht zählt ab der Meldung an die zuständige Behörde. Die drei gestuften Berichte als signiertes JSON, STIX 2.1 oder PDF sind geplant und auf den von Rediacc gehosteten Konten noch nicht verfügbar ([Vorfallsberichte](/de/docs/incident-reports)). Netzwerk-Flow-Aufzeichnungen sind geplant und auf den von Rediacc gehosteten Konten noch nicht verfügbar. Sie zeigen Volumen und Ziel, nicht den Inhalt ([Forensik](/de/docs/forensics)).

## Belege

- **Kopiergeschwindigkeit:** Ein Produktions-Repository mit 128 GB wurde von Anfang bis Ende in 7,2 Sekunden geforkt, auf einer Produktionsmaschine mit fast voller Festplatte ([PocketOS-Test](/de/blog/i-tested-rediacc-against-the-pocketos-incident)). Andere Hardware und andere Repository-Strukturen ergeben andere Zahlen; die Übungsroutine sollte auf dem größten eigenen Repository des Teams gemessen werden.
- **Nachweis der Wiederherstellung:** Ein Snapshot gilt erst als `proven`, nachdem `rdc backup check orders` oder `--restore-test` echten Inhalt mit der Passphrase geöffnet hat ([Backups prüfen und reparieren](/de/docs/backup-restore-verify)).
- **Manipulationsnachweis:** Das lokale Audit-Log verkettet jede Zeile mit der vorherigen, daher bricht eine bearbeitete oder gelöschte Zeile die Kette ab dieser Stelle ([Audit-Log](/de/docs/ai-agents-safety-audit)).

## Grenzen

| Was Rediacc liefert | Was beim Team bleibt |
|---|---|
| Eine frische, isolierte Kopie der Produktion für jede Übung | Den Pen-Test selbst: Getestet wird weiterhin von einem Red Team oder einer Prüffirma |
| Wiederherstellungstests, die einen Snapshot als `proven` markieren | Die Smoke-Tests und was „funktioniert“ für jede App bedeutet |
| Einen datierten Verlauf jedes Befehls, der über die Webkonsole oder `--proxy` lief | Die Runbooks: wann geforkt, umgeschaltet, Kunden informiert und die Polizei gerufen wird |
| Vorfallsfristen und signierte Entwürfe der gestuften Berichte (kostenpflichtige Tarife) | Die Entscheidung, ob ein Vorfall meldepflichtig ist, und die Meldung bei der Behörde |
| Für kostenpflichtige Tarife geplant: Flow-Aufzeichnungen und Anomaliehinweise für Repositories mit aktivierter Erfassung | Ein SIEM und ein 24x7-SOC: Einen Konnektor für Splunk, Datadog oder Sentinel gibt es derzeit nicht |

Zwei weitere Grenzen. Ein Fork teilt sich den Kernel des Hosts, daher lassen sich Kernel- und Betriebssystem-Upgrades auf diesem Weg nicht testen. Und eine Kopie, die bei laufender App entsteht, ist absturzkonsistent, also im selben Zustand wie nach einem Stromausfall. Die Wiederherstellung der Datenbank beim Start gehört daher zu dem, was die Übung testet.

Wenn die Antwort auf „Wer betreibt das SIEM, das SOC und die Meldung nach Artikel 23?“ „noch niemand“ lautet, gehört dieses Gespräch vor jedes Übungswerkzeug.

## Nächster Schritt

Lesen Sie die Zuordnung nach Artikeln in [NIS2 und DORA](/de/docs/legal-nis2-dora) und führen Sie dann Schritt 1 der Routine an einem Repository mit dem [Tutorial: Forking](/de/docs/tutorial-forking) aus. Die Beschaffungssicht steht im [Beitrag zur Lieferkette](/de/blog/nis2-supply-chain-self-hosted), die Budgetsicht in [der echten Rechnung](/de/blog/nis2-the-real-bill).
