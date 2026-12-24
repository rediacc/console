---
title: "Maschinen und Cluster"
description: "Wie viele Maschinen eine Lizenz abdeckt, warum eine neue Maschine die ersten 7 Tage frei ist, was über dem Limit geschieht und wie Cluster gezählt werden."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: de
sourceHash: "7ab98f3ff45440c6"
sourceCommit: "78d215d516aad1760ea908dc024e7dc8c27a9927"
---

# Maschinen und Cluster

Eine Lizenz deckt bis zu 5 Maschinen ab, auf denen Ihre Apps laufen, alle gleichzeitig. Eine neu hinzugefügte Maschine ist die ersten 7 Tage frei.

## Wie eine Maschine gezählt wird

- Eine Maschine zählt ab dem achten Tag nach ihrer ersten App-Lizenz, solange sie eine gültige besitzt.
- Sie können so viele neue Maschinen gleichzeitig haben, wie Ihr Tarif abdeckt, und nie mehr als 100, sofern Ihre Bestellung nichts anderes vorsieht. Neue Arbeit auf einer weiteren wird abgelehnt, und nichts wird angelegt. Die Wiederherstellung Ihrer eigenen Daten geht dort trotzdem; ein älteres `rdc` aktualisieren Sie zuerst.
- Eine Maschine wird an ihrer Hardware- und Systemkennung erkannt. Zieht sie auf neue Hardware um, bleibt sie 40 Tage lang dieselbe Maschine, in einem Gratis-Tarif, für den nie gezahlt wurde, 72 Stunden. Ein neu installiertes System ist eine neue Maschine.
- Eine Maschine, die nur eine übertragene, nie gestartete Kopie speichert, zählt nicht.

| Tarif | Abgedeckte Maschinen | Neue Maschinen gleichzeitig |
|---|---|---|
| Gratis-Konto | 2 | 2 |
| Professional, kostenlos bei Erfüllung der Voraussetzungen | 3 (1, bis die Freigabe abgeschlossen ist) | 3 (1) |
| Professional | 5 pro Lizenz | ebenso viele |
| Business | 5 pro Lizenz | ebenso viele, höchstens 100 |
| Enterprise | 5 pro Lizenz oder die Zahl der Bestellung | 100 oder die Zahl der Bestellung |

## Eine Maschine entfernen

Entfernen Sie eine Maschine, die Sie nicht mehr nutzen, und ihr Platz ist sofort frei. Was darauf läuft, läuft weiter. Ist sie nach 7 Tagen noch in Gebrauch, kommt sie mit ihrer nächsten Erneuerung oder ihrem nächsten Backup von selbst zurück und zählt wieder. Inhaber und Admins können eine Maschine entfernen und das innerhalb von 24 Stunden rückgängig machen. In den ersten 7 Tagen kann auch entfernen, wer die Maschine hinzugefügt hat.

## Über dem Limit

| Wann | Was wartet | Was weitergeht |
|---|---|---|
| Ab dem Tag, an dem eine Maschine zählt und der Tarif voll ist | Neue Arbeit auf den überzähligen Maschinen: erstellen, kopieren, hierher verschieben, testweise wiederherstellen | Laufende Apps, Neustarts, Erneuerungen, Backups |
| Nach 30 Tagen | Dieselbe Arbeit auf allen Maschinen | Dasselbe, und das Verschieben einer App auf eine abgedeckte Maschine |
| Wiederherstellung Ihrer eigenen Daten | Wartet nie. Ein älteres `rdc` aktualisieren Sie zuerst | Geht auf jeder Maschine |
| Wieder innerhalb des Tarifs | Nichts | Alles, sofort |

Überzählig sind die zuletzt hinzugefügten Maschinen, sofern Inhaber oder Admins keine anderen wählen. Der Inhaber erhält eine E-Mail am Tag 5 einer neuen Maschine, die überzählig wird, am Tag der Überschreitung sowie 7 und 23 Tage danach. Scheint die Zählung falsch, antworten Sie auf die E-Mail: Ein Mensch prüft sie, und die 30 Tage pausieren.

## Monatliche Ausstellungen von Repository-Lizenzen

Die Nutzungsseite des Portals und `rdc plan status -m <machine>` zeigen die Zahl für den laufenden Kalendermonat (UTC). Eine App zählt einmal pro Maschine und Monat. Eine weitere Lizenz für sie dort, zum Beispiel durch `rdc plan refresh`, zählt nicht. Auch eigene Erneuerungen der Maschine und fehlgeschlagene Versuche zählen nicht.

## Cluster

Clustering ist Teil einer Enterprise-Vereinbarung, von einem zertifizierten Partner vor Ort oder direkt von Rediacc. Eine Selbstbedienung über das Portal gibt es dafür nicht.

1. **Ein Node ist eine Maschine.** Der Cluster selbst wird nicht gezählt.
2. **Das Aufbauen ist kostenlos.** Ein Node zählt, sobald eine App darauf platziert wird, und seine ersten 7 Tage sind frei wie bei jeder Maschine.
3. **Ein Cluster-Fork auf vorhandenen Nodes** fügt keine Maschine hinzu.
4. **Einen Cluster verkleinern** oder auflösen gibt die Plätze seiner Nodes frei.

Die Aktivierungszahlen für Cluster werden in der Bestellung vereinbart. Dieses Gespräch beginnen Sie unter [Kontakt](/de/contact).

## Verwandte Themen

- [Abonnement & Lizenzierung](/de/docs/subscription-licensing)
- [Lizenzerneuerung auf Maschinen](/de/docs/subscription-licensing-renewal)
