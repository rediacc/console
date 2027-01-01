---
title: "Maschinen und Cluster"
description: "Wie viele Maschinen eine Lizenz abdeckt, warum eine neue Maschine die ersten 7 Tage kostenlos ist, was über dem Limit geschieht und wie Cluster gezählt werden."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: de
sourceHash: "fe45ab4fe73577b3"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Maschinen und Cluster

Eine Lizenz deckt bis zu 5 Maschinen ab, auf denen die Apps des Kunden laufen, alle gleichzeitig. Eine neue Maschine ist die ersten 7 Tage kostenlos, sodass ein kurzer Test, ein Umzug oder ein Ersatz auf einer anderen Maschine keine zusätzliche Lizenz braucht. Die Zahl der Lizenzen pro Tarif steht auf der [Preisseite](/de/pricing).

## Wie eine Maschine gezählt wird

- Eine Maschine zählt ab dem achten Tag nach ihrer ersten App-Lizenz, solange eine App auf ihr eine Lizenz hat, deren Verlängerungstermin nicht überschritten ist.
- Gleichzeitig sind so viele neue Maschinen möglich, wie der Tarif abdeckt, und nie mehr als 100, sofern die Bestellung nichts anderes vorsieht. Neue Arbeit auf einer weiteren wird abgelehnt, und nichts wird angelegt. Die Wiederherstellung der eigenen Daten des Kunden geht dort trotzdem; ein älteres `rdc` muss zuerst aktualisiert werden.
- Eine Maschine wird an ihrer Hardware- und Systemkennung erkannt. Zieht sie auf neue Hardware um, bleibt sie dieselbe Maschine, wenn ihre Lizenz innerhalb von 40 Tagen nach der Ausstellung aktualisiert wird, in einem Gratis-Tarif, für den nie gezahlt wurde, innerhalb von 72 Stunden. Ein neu installiertes System ist eine neue Maschine.
- Eine Maschine, die nur eine übertragene, nie gestartete Kopie speichert, zählt nicht.

| Tarif | Abgedeckte Maschinen | Neue Maschinen gleichzeitig |
|---|---|---|
| Gratis-Konto | 2 | 2 |
| Professional, kostenlos bei Erfüllung der Voraussetzungen | 3 (1, bis die Freigabe abgeschlossen ist) | 3 (1) |
| Professional | 5 pro Lizenz | ebenso viele |
| Business | 5 pro Lizenz | ebenso viele, höchstens 100 |
| Enterprise | 5 pro Lizenz oder die Zahl der Bestellung | 100 oder die Zahl der Bestellung |

## Eine Maschine entfernen

Wird eine Maschine entfernt, die nicht mehr genutzt wird, ist ihr Platz sofort frei. Alles auf ihr läuft weiter: Apps, Lizenzerneuerungen, Backups und die Wiederherstellung der eigenen Daten des Kunden. Nur neue Arbeit wartet dort 7 Tage lang. Wird die Maschine nach 7 Tagen noch genutzt, kommt sie von selbst zurück und zählt wieder. Eine ausgeschaltete Maschine bleibt entfernt. Inhaber und Admins können jede Maschine entfernen und das innerhalb von 24 Stunden rückgängig machen. In ihren ersten 7 Tagen kann eine Maschine auch entfernen, wer sie hinzugefügt hat, und das auf dieselbe Weise rückgängig machen.

## Über dem Limit

Deckt der Tarif weniger Maschinen ab, als vorhanden sind, stoppt nichts, was läuft, und es entstehen keine Zusatzkosten.

| Wann | Was wartet | Was weitergeht |
|---|---|---|
| Ab dem Tag, an dem eine Maschine zählt und der Tarif voll ist | Neue Arbeit auf den überzähligen Maschinen: erstellen, kopieren, dorthin verschieben, testweise wiederherstellen | Laufende Apps, Neustarts, Erneuerungen, Backups |
| Nach 30 Tagen | Dieselbe Arbeit auf allen Maschinen | Dasselbe, und das Verschieben einer App auf eine abgedeckte Maschine |
| Wiederherstellung der eigenen Daten des Kunden | Wartet nie. Ein älteres `rdc` muss zuerst aktualisiert werden | Funktioniert auf jeder Maschine, auch auf einer entfernten |
| Wieder innerhalb des Tarifs, nachdem eine Maschine entfernt oder eine Lizenz hinzugefügt wurde | Nichts | Alles, sofort |

Überzählig sind die zuletzt hinzugefügten Maschinen, sofern Inhaber oder Admins keine anderen wählen. Der Inhaber erhält eine E-Mail am Tag 5 einer neuen Maschine, die überzählig wird, am Tag der Überschreitung sowie 7 und 23 Tage danach. Die letzten drei nennen die überzähligen Maschinen und den Tag, ab dem neue Arbeit auf allen Maschinen wartet. Diese Frist beginnt mit der E-Mail über die Überschreitung. Scheint die Zählung falsch, genügt eine Antwort auf die E-Mail oder eine Nachricht an den [Support](/de/contact): Ein Mensch prüft sie. Bis zur Antwort wartet keine Arbeit wegen der Zählung, und die 30 Tage pausieren.

## Monatliche Ausstellungen von Repository-Lizenzen

Die Nutzungsseite des Portals und `rdc plan status -m <machine>` zeigen die Zahl für den laufenden Kalendermonat (UTC). Eine App zählt einmal pro Maschine und Monat. Eine weitere Lizenz für sie dort, zum Beispiel durch `rdc plan refresh`, zählt nicht. Auch eigene Erneuerungen der Maschine und fehlgeschlagene Versuche zählen nicht.

## Cluster

Clustering ist Teil einer Enterprise-Vereinbarung, von einem zertifizierten Partner vor Ort oder direkt von Rediacc. Eine Selbstbedienung über das Portal gibt es dafür nicht.

1. **Ein Node ist eine Maschine.** Der Cluster selbst wird nicht gezählt, aber jeder Node, auf dem Apps laufen.
2. **Das Aufbauen ist kostenlos.** Das Anlegen des Clusters, das Beitreten von Nodes und der Aufbau der Control-Plane brauchen keine Lizenz. Ein Node zählt, sobald eine App darauf platziert wird, und seine ersten 7 Tage sind kostenlos wie bei jeder Maschine.
3. **Ein Cluster-Fork auf vorhandenen Nodes** fügt keine Maschine hinzu. Jedes Repository im geforkten Cluster erhält bei der ersten Nutzung eine eigene Lizenz.
4. **Einen Cluster verkleinern** oder auflösen gibt die Plätze seiner Nodes frei.
5. **Wachstum stoppt nichts.** Ein Cluster mit mehr Nodes, als der Tarif abdeckt, läuft weiter. Neue Arbeit wartet wie unter [Über dem Limit](#over-the-limit) beschrieben.

Die Zahl der Maschinen für Cluster wird in der Bestellung vereinbart. Dieses Gespräch beginnt unter [Kontakt](/de/contact).

## Verwandte Themen

- [Abonnement & Lizenzierung](/de/docs/subscription-licensing)
- [Lizenzerneuerung auf Maschinen](/de/docs/subscription-licensing-renewal)
