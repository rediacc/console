---
title: Limits & Kontingente
description: >-
  Referenz zu den Limits, Höchstwerten und Kontingenten, die für Rediacc-Repositories,
  Dienste, Netzwerk und Speicher gelten.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: de
sourceHash: "086b080b3a432228"
sourceCommit: "1afcd90e5ab6624bd345bced25349c622c47c5e9"
---

# Limits & Kontingente

Diese Seite sammelt die Limits, die eine Bereitstellung prägen. Drei sind hart und wachsen nicht mit der Hardware: 61 Dienste pro Repository, ein Linux-6.1-Kernel als Minimum und die Let's-Encrypt-Grenze für Zertifikate pro Domain. Alles andere ist weich und wächst mit der Maschine. Planabhängige Zahlen (Repository-Größe, Benutzer, Repositories, gehosteter Backup-Speicher) stehen auf der [Preisseite](/de/pricing).

## Dienste pro Repository

Ein Repository führt bis zu **61 Dienste** gleichzeitig aus. Jeder Dienst erhält eine eigene private IP-Adresse, und der Adressblock eines Repositorys hat 61 Plätze. Das Erreichen der Grenze deutet meist auf ein Architekturproblem hin: Verlagern Sie Sidecars und Monitoring-Agenten in ein eigenes Repository oder verringern Sie die Zahl unabhängiger Prozesse.

## Repositories und Forks

Es gibt keine harte Obergrenze für Repositories pro Maschine. Platte, RAM und CPU entscheiden:

| Ressource | Wirkung |
|---|---|
| Platte | Jedes Repository ist verschlüsselt und im Datastore-Pool gespeichert, und alle Repositories müssen hineinpassen |
| RAM | Jedes laufende Repository startet einen eigenen Docker-Daemon und eigene Container |
| CPU | Paralleles Starten, Sichern und Forken erzeugt vorübergehende Last |

Maschinen mit 32 GB RAM und 500 GB Speicher betreiben üblicherweise 100 oder mehr Repositories. Auch für Forks gibt es keine Grenze. Ein Fork teilt unveränderte Daten mit seiner Quelle, hat eigene Adressen und einen eigenen Docker-Daemon und belegt nur für nach der Erstellung geschriebene Daten Platz.

## Datastore und Repository-Größe

Der Datastore ist ein Pool fester Größe, der bei der Maschineneinrichtung angelegt wird. Er wächst nie von selbst.

- Das empfohlene Minimum sind 50 GB, das Maximum ist die Platte.
- [Vergrößern Sie den Pool](/de/docs/setup-datastore#grow-a-datastore) von Hand. Der Pool aus der Maschineneinrichtung wächst im laufenden Betrieb, ein zusätzlicher lokaler offline.
- Der Pool braucht **Linux-Kernel 6.1 oder neuer**.

Jedes Repository hat eine bei der Erstellung festgelegte Maximalgröße, standardmäßig 10 GB. Ändern Sie sie von Hand mit `rdc repo resize` oder legen Sie eine [automatische Größenrichtlinie](/de/docs/repositories-storage#automatic-size-policy) fest, damit die Maschine es online bis zu einer ausdrücklichen Obergrenze vergrößert. Nur Repositories wachsen automatisch, nie der Pool. Ein Repository belegt nur, was geschrieben wurde, und [`repo trim`](/de/docs/repositories-storage#reclaim-space-with-trim) gibt freigewordenen Platz an den Pool zurück. Kontingente können sich zu mehr als dem Pool summieren, beobachten Sie daher den [Speicher-Zustandsbericht](/de/docs/monitoring#storage-health).

## CLI

| Limit | Wert |
|---|---|
| Gleichzeitige `rdc`-Befehle pro Maschine | Unbegrenzt, jeder öffnet seine eigene SSH-Verbindung |
| Parallele Repository-Starts (`repo up --all`) | Standardmäßig 3, einstellbar mit `--concurrency` |
| Dauer einer `rdc`-Sitzung | Kein Timeout |

## Verwandte Themen

- [Ports, Routen und Zertifikate](/de/docs/limits-networking)
- [Backup-Limits und Kontingent](/de/docs/limits-backups)
- [Unterstützte Systeme und Checkpoint-Limits](/de/docs/limits-platform)
- [Anforderungen](/de/docs/requirements)
