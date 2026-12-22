---
title: "Maschinen-Slots und Cluster"
description: "Wie Floating-Lizenzen Maschinen-Slots belegen und freigeben, wie viele verschiedene Maschinen eine Lizenz in einem Monat abdeckt, wie sich Ausstellung und Erneuerung unterscheiden und wie Cluster gemessen werden."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: de
sourceHash: "dcc886e5a8c9e94f"
sourceCommit: "43462924e7e06e84093c7bae1192bfc215e0ed55"
---

# Maschinen-Slots und Cluster

Jede Floating-Lizenz deckt jeweils eine Maschine ab. Der Account-Server verfolgt, welche Maschinen einen Slot halten, und lehnt es ab, Kapazität über das Abonnement hinaus hinzuzufügen. Die Zahl der Lizenzen pro Plan steht auf der [Preisseite](/de/pricing).

## Wie ein Slot gehalten wird

Eine Maschine hält einen Slot, während sie einen Server erstellt, kopiert, verschiebt oder wiederherstellt oder die Lizenz eines laufenden Servers verlängert, und noch 5 Stunden danach. Jeder dieser Vorgänge startet die 5 Stunden neu, danach gibt sich der Slot von selbst frei. Eine Lizenzaktualisierung, die nichts ändert, weil jede Lizenz auf der Maschine noch aktuell ist, hält keinen Slot. Zwischen diesen Zeitpunkten hält ein laufender Server keinen Slot, und er läuft in jedem Fall weiter. Ein einzelner Slot kann daher in einem Monat mehrere Maschinen nacheinander bedienen, innerhalb des unten beschriebenen Monatslimits.

Die Obergrenze stammt aus dem Abonnement, sodass eine ausgehandelte Zahl wirkt, sobald sie gesetzt ist. Der Gratis-Tarif hat 1 Slot, Professional, kostenlos bei Erfüllung der Voraussetzungen, hat 3, und ein kostenpflichtiger Tarif hat einen Slot pro Floating-Lizenz.

### Verschiedene Maschinen pro Monat

Ab dem 17. Januar 2027, wenn Version 2026-12-18 der Nutzungsbedingungen in Kraft tritt, deckt jede Lizenz bis zu 5 verschiedene Maschinen pro Kalendermonat (UTC) ab, eine nach der anderen. Bei einem kostenlos bereitgestellten Tarif sind es 3 pro Maschinen-Slot: 3 Maschinen im Monat im Gratis-Tarif, 9 bei Professional ohne Kosten und 3, solange Professional ohne Kosten mit vorläufigen Limits läuft. Die Werte gelten gemeinsam für das ganze Abonnement, und ein Bestellformular kann einen anderen Wert festlegen.

- Abgelehnt wird nur die Lizenzierung einer Maschine, die in diesem Monat noch nicht gezählt wurde. Erneuerungen, Backups und Arbeit auf einer Maschine, die in diesem Monat bereits gezählt wurde, werden nie abgelehnt.
- Ein Server, der innerhalb der 40-tägigen Kulanz aus [Eine VM verschieben](/de/docs/subscription-licensing-operations#moving-a-vm) auf neue Hardware umzieht, zählt als dieselbe Maschine.

## Die Ausstellung blockiert, die Erneuerung nicht

- **Das Ausstellen einer neuen Lizenz stoppt an der Obergrenze.** Sind alle Slots belegt, scheitert das Erstellen, Kopieren, Verschieben oder Wiederherstellen eines Servers auf einer Maschine ohne Slot mit `MAX_MACHINES_REACHED`, und nichts wird bereitgestellt. Es funktioniert wieder, sobald ein Slot frei wird oder Lizenzen hinzukommen.
- **Bei einem kostenpflichtigen Tarif stoppt das Erneuern einer vorhandenen Lizenz nie.** Eine Maschine, die erneuert, während alle Slots belegt sind, läuft weiter, ob sie selbst erneuert oder `rdc` für sie erneuert, und ihr Slot wird als über dem Limit markiert. Die Markierung erscheint im Portal unter Settings > Usage > Machine slots und in `rdc plan status` und verschwindet, wenn die Maschine wieder innerhalb des Limits liegt. Backups laufen weiter.
- **Bei einem kostenlos bereitgestellten Tarif wird eine Erneuerung über dem Limit abgelehnt**, mit `RENEWAL_OVER_MACHINE_LIMIT`, außer in den 30 Tagen nach dem Ende eines kostenpflichtigen Tarifs. Die installierte Lizenz bleibt bestehen, und die Maschine läuft damit weiter, bis sie hart abläuft.

Bei einem kostenpflichtigen Tarif ist eine Maschine, die eine Lizenz erneuert, die sie bereits hält, keine neue Kapazität, und sie abzulehnen würde Backups auf Infrastruktur stoppen, die bereits bezahlt war.

## Monatliche Ausstellungen von Repository-Lizenzen

Die Nutzungsseite des Portals und `rdc plan status -m <machine>` zeigen die Zahl für den laufenden Kalendermonat (UTC). Die Zahl umfasst Erstausstellungen und Aktualisierungen, die eine neu signierte Lizenz zurückgeben. Fehlgeschlagene Versuche und unveränderte Batch-Einträge werden nicht gezählt.

## Cluster

Clustering ist Teil einer Enterprise-Vereinbarung, von einem zertifizierten Partner in Ihrem Land oder direkt von Rediacc. Eine Selbstbedienung über das Portal gibt es dafür nicht.

1. **Ein Node ist eine Maschine.** Ein Cluster hat keine Lizenzidentität. Jeder Node zählt wie eine eigenständige Maschine.
2. **Kein Pooling.** Ein Node belegt seinen eigenen Slot, sobald erstmals ein Repository darauf platziert wird, mit derselben Haltezeit von 5 Stunden.
3. **Das Aufbauen ist kostenlos, das Platzieren wird gemessen.** Das Anlegen des Clusters, das Beitreten von Nodes und der Aufbau der Control-Plane belegen keine Slots. Die Messung beginnt, wenn ein Repository auf einem Node landet.
4. **Ein Cluster-Fork wird erneut gemessen.** Jedes Repository in einem geforkten Cluster erhält bei der ersten Nutzung eine eigene Lizenz. Das Migrieren eines Repositorys zwischen Maschinen behält seine Lizenz.
5. **Die Erneuerung bleibt weich.** Ein Cluster, der über seine Zahl hinaus gewachsen ist, läuft weiter und meldet seine Nodes über dem Limit. Das Hinzufügen eines Nodes stoppt weiterhin an der Obergrenze.

Die Aktivierungszahlen für Cluster werden in der Bestellung vereinbart. Dieses Gespräch beginnen Sie unter [Kontakt](/de/contact).

## Verwandte Themen

- [Abonnement & Lizenzierung](/de/docs/subscription-licensing)
- [Lizenzerneuerung auf Maschinen](/de/docs/subscription-licensing-renewal)
