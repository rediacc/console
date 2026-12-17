---
title: "Maschinen-Slots und Cluster"
description: "Wie Floating-Lizenzen Maschinen-Slots belegen und freigeben, wie sich Ausstellung und Erneuerung unterscheiden und wie Cluster gemessen werden."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: de
sourceHash: "3d270cd7686f5ccc"
sourceCommit: "e3fe4aeea5dfda6e29051ba8458d1b52ad4ac872"
---

# Maschinen-Slots und Cluster

Jede Floating-Lizenz deckt eine Maschine ab. Der Account-Server verfolgt, welche Maschinen einen Slot halten, und lehnt es ab, Kapazität über das Abonnement hinaus hinzuzufügen. Die Zahl der Lizenzen pro Plan steht auf der [Preisseite](/de/pricing).

## Wie ein Slot gehalten wird

Eine Maschine hält einen Slot, während sie einen Server erstellt, kopiert, verschiebt oder wiederherstellt oder die Lizenz eines laufenden Servers verlängert, und noch 5 Stunden danach. Jeder dieser Vorgänge startet die 5 Stunden neu, danach gibt sich der Slot von selbst frei. Zwischen diesen Zeitpunkten hält ein laufender Server keinen Slot, und er läuft in jedem Fall weiter. Ein einzelner Slot kann daher über einen Monat mehrere Maschinen abdecken, solange nicht alle gleichzeitig aktiv sind.

Die Obergrenze stammt aus dem Abonnement, sodass eine ausgehandelte Zahl wirkt, sobald sie gesetzt ist. Der Gratis-Tarif hat 1 Slot, Professional, kostenlos bei Erfüllung der Voraussetzungen, hat 3, und ein kostenpflichtiger Tarif hat einen Slot pro Floating-Lizenz.

## Die Ausstellung blockiert, die Erneuerung nicht

- **Das Ausstellen einer neuen Lizenz stoppt an der Obergrenze.** Sind alle Slots belegt, scheitert die Anfrage mit `MAX_MACHINES_REACHED`, und nichts wird bereitgestellt.
- **Das Erneuern einer vorhandenen Lizenz stoppt nie.** Eine Maschine, die erneuert, während alle Slots belegt sind, läuft weiter, und ihr Slot wird als über dem Limit markiert. Die Markierung erscheint im Portal unter Settings > Usage > Machine slots und in `rdc plan status` und verschwindet, wenn die Maschine wieder innerhalb des Limits liegt.

Eine Maschine, die eine Lizenz erneuert, die sie bereits hält, ist keine neue Kapazität, und sie abzulehnen würde Backups auf Infrastruktur stoppen, die bereits bezahlt war.

## Monatliche Ausstellungen von Repository-Lizenzen

Die Nutzungsseite des Portals und `rdc plan status -m <machine>` zeigen die Zahl für den laufenden Kalendermonat (UTC). Die Zahl umfasst Erstausstellungen und Aktualisierungen, die eine neu signierte Lizenz zurückgeben. Fehlgeschlagene Versuche und unveränderte Batch-Einträge werden nicht gezählt.

## Cluster

Clustering wird über Partner als Teil einer Enterprise-Vereinbarung verkauft. Eine Selbstbedienung über das Portal gibt es dafür nicht.

1. **Ein Node ist eine Maschine.** Ein Cluster hat keine Lizenzidentität. Jeder Node zählt wie eine eigenständige Maschine.
2. **Kein Pooling.** Ein Node belegt seinen eigenen Slot, sobald erstmals ein Repository darauf platziert wird, mit derselben Haltezeit von 5 Stunden.
3. **Das Aufbauen ist kostenlos, das Platzieren wird gemessen.** Das Anlegen des Clusters, das Beitreten von Nodes und der Aufbau der Control-Plane belegen keine Slots. Die Messung beginnt, wenn ein Repository auf einem Node landet.
4. **Ein Cluster-Fork wird erneut gemessen.** Jedes Repository in einem geforkten Cluster erhält bei der ersten Nutzung eine eigene Lizenz. Das Migrieren eines Repositorys zwischen Maschinen behält seine Lizenz.
5. **Die Erneuerung bleibt weich.** Ein Cluster, der über seine Zahl hinaus gewachsen ist, läuft weiter und meldet seine Nodes über dem Limit. Das Hinzufügen eines Nodes stoppt weiterhin an der Obergrenze.

Die Aktivierungszahlen für Cluster werden in der Bestellung vereinbart. Dieses Gespräch beginnen Sie unter [Kontakt](/de/contact).

## Verwandte Themen

- [Abonnement & Lizenzierung](/de/docs/subscription-licensing)
- [Lizenzerneuerung auf Maschinen](/de/docs/subscription-licensing-renewal)
