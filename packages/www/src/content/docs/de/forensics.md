---
title: "Forensik: Beweise aus einem kompromittierten Repository"
description: "Netzwerk-Flows und Öffnungen sensibler Dateien pro Repository auf einer gewählten Erfassungsstufe aufzeichnen, aufbewahrt als signierte, verkettete Beweise, die eine Kompromittierung überstehen."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: de
sourceHash: "a4fb641949a85020"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Forensik

Die Forensik beantwortet zwei Fragen, nachdem Software in einem Repository kompromittiert wurde: Wann wurden Daten entnommen, und welche. Rediacc kann kein Loch in Software von Drittanbietern schließen, daher zeichnet es Beweise auf, die die Kompromittierung überstehen. Ein Collector auf der Maschine schreibt die Datensätze außerhalb des Repositorys, und sie werden in einen Speicher übertragen, den die Administratoren des Kunden nicht ändern können. Auf den von Rediacc gehosteten Konten ist dieser Speicher geplant und noch nicht verfügbar, dort werden also keine Datensätze aufbewahrt.

Die Datensätze belegen Volumen, Ziel und Zeitpunkt, nicht den Inhalt. Der [Vorfall-Workflow](/de/docs/incident-response) liest sie, und [Vorfallberichte](/de/docs/incident-reports) machen daraus signierte Dokumente für eine Aufsichtsbehörde.

## Was aufgezeichnet wird

Die Erfassung gilt pro Repository.

| Datensatz | Inhalt |
|---|---|
| Netzwerk-Flow | Zeit, Prozess, Zieladresse und Port, Protokoll, Bytes aus und ein, DNS-Name, ASN und Land, wenn bekannt |
| Dateiöffnung | Zeit, Prozess und Pfad, für einen Pfad auf der Liste sensibler Pfade |
| Heartbeat | Eine signierte Markierung in jedem Batch, sodass ein gestoppter Collector als Lücke und nicht als Stille erscheint |

Die Standardliste sensibler Pfade deckt `.env`-Dateien, Schlüssel, Zertifikate, Passwortdatenbanken und Datenbank-Dumps ab. Ein Repository kann die Liste erweitern oder ersetzen. Nutzlasten und Dateiinhalte werden nie aufgezeichnet.

## Die Erfassungsstufe festlegen

Jedes Repository hat eine Stufe. Eine höhere Stufe zeichnet alles auf, was eine niedrigere aufzeichnet.

| Stufe | Aufgezeichnet |
|---|---|
| `basic` | Alle 5 Minuten eine Zusammenfassung pro Ziel, Port und Protokoll |
| `standard` | Jede Minute ein Flow-Datensatz, mit Prozess und DNS-Name |
| `full` | Standard, plus Dateiöffnungen auf sensiblen Pfaden |

```bash
rdc forensics level mail standard
```

Die Stufe ist auf das begrenzt, was der Tarif enthält, und ein Tarif ohne Forensik-Kontingent zeichnet nichts auf. Die Forensik gibt es nur für kostenpflichtige Tarife, und ein Upgrade beginnt ohne Verlauf. Das Forensik-Kontingent eines Tarifs beträgt ein Viertel seines Kontingents für Backup-Speicher ([Preise](/de/pricing)).

Ein Repository, dessen ausgehender Verkehr weit über seine eigene Norm springt, schaltet automatisch für 24 Stunden auf `full` um ([Forensik: Erkennung](/de/docs/forensics-detection)).

## Kontingent und Aufbewahrung

Ist das Kontingent voll, werden die ältesten Datensätze zuerst entfernt. Die neuesten 7 Tage sind gesperrt und werden nie entfernt. Übersteigen allein die gesperrten Datensätze das Kontingent, werden neue Batches abgelehnt, und die Stufe fällt auf `basic`, wenn die voraussichtliche Aufnahme nicht passen würde. Owner und Admins werden bei 80 Prozent des Kontingents, beim Abfall auf `basic` und bei einer Ablehnung benachrichtigt.

Datensätze innerhalb eines erklärten Vorfalls werden bis 30 Tage nach dem Abschluss des Vorfalls aufbewahrt ([Reaktion auf Vorfälle](/de/docs/incident-response)).

## Integrität

Datensätze werden alle 30 Sekunden in Batches übertragen. Jeder Batch wird von der Maschine signiert und mit dem vorigen verkettet, sodass ein entfernter oder bearbeiteter Batch die Kette bricht. Die Maschine kann Datensätze hinzufügen, aber nicht überschreiben oder löschen. Batches warten bei einem Verbindungsverlust lokal. Tägliche Audit-Dateien werden auf dieselbe Weise verkettet.

`rdc forensics verify` und die Schaltfläche **Nachweise prüfen** auf der Untersuchungsseite berechnen die Ketten neu und listen jede Lücke oder Bearbeitung auf.

## Was Rediacc lesen kann

Der Account-Server liest Ziele, Ports, Prozessnamen, DNS-Namen, Byte-Zahlen und sensible Dateipfade, weil die Zeitleiste und die Erkennung sie brauchen. Eingehende Client-Adressen werden gekürzt gespeichert und nach 30 Tagen vollständig gelöscht, und die Kette lässt sich weiterhin verifizieren. Ausgehende Ziele bleiben vollständig, denn sie sind der Beweis.

Kunden lesen Datensätze über eine Untersuchung, die einen kostenpflichtigen Tarif, die Rolle Owner oder Admin und eine kürzliche erneute Authentifizierung voraussetzt. Jeder Aufruf wird protokolliert. Der Rediacc-Support sieht Forensikdaten nur im Rahmen einer zeitlich begrenzten Freigabe, die der Kunde erteilt. Die Verarbeitungsbedingungen stehen in der [Auftragsverarbeitungsvereinbarung](/de/data-processing-agreement).

## Verwandte Themen

- [Forensik: Erkennung](/de/docs/forensics-detection)
- [Reaktion auf Vorfälle](/de/docs/incident-response)
- [Vorfallberichte](/de/docs/incident-reports)
