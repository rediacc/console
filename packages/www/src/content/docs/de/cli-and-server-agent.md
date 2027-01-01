---
title: "Die CLI und der Server-Agent"
description: "Was auf der Workstation läuft, was auf dem Server läuft und warum die tägliche Arbeit nur rdc braucht."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: de
sourceHash: "fc35718b4066450d"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Die CLI und der Server-Agent

Rediacc besteht aus zwei Teilen. Die CLI `rdc` läuft auf der Workstation, der Rediacc-Agent auf jedem Server. Nur `rdc` wird von Hand installiert. Jede Aufgabe wird über `rdc` gestartet.

| | rdc | Rediacc-Agent |
|---|-----|-------|
| **Läuft auf** | Der Workstation | Jedem Server |
| **Verbindet über** | SSH | Erhält Aufträge von `rdc` |
| **Verwendet von** | Allen Benutzern | Wird von `rdc` gesteuert, nichts von Hand zu bedienen |
| **Installation** | Von Hand installiert | Von `rdc` installiert und aktuell gehalten |

> Die tägliche Arbeit läuft vollständig über `rdc`.

## Wie sie zusammenarbeiten

Jeder `rdc`-Befehl erledigt die ganze Aufgabe von der Workstation aus:

1. Liest die lokale Konfiguration (`~/.config/rediacc/rediacc.json`)
2. Verbindet sich über SSH mit dem Server
3. Aktualisiert den Rediacc-Agenten auf dem Server, wenn eine neuere Version nötig ist
4. Führt die Operation auf dem Server aus
5. Gibt das Ergebnis an das Terminal zurück

Weder eine manuelle SSH-Sitzung noch ein Installationsschritt auf dem Server gehören zum Ablauf.

## Verwenden Sie `rdc` für die normale Arbeit

Alle gängigen Aufgaben laufen über `rdc` auf der Workstation:

```bash
# Einen neuen Server einrichten
rdc machine setup server-1

# Ein Repository erstellen und starten
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Ein Repository stoppen
rdc repo down my-app

# Maschinengesundheit prüfen
rdc machine health server-1
```

Siehe den [Schnellstart](/de/docs/quick-start) für eine vollständige Anleitung.

Eine interaktive Shell auf einem Server öffnet `rdc term connect server-1`. Eine kleine Gruppe von Befehlen für die Arbeit direkt auf dem Server, etwa für die Notfallwiederherstellung, wenn die Workstation keine Verbindung herstellen kann, ist in der [Server-Referenz](/de/docs/server-reference) aufgeführt. Sie benötigen Root-Rechte (`sudo`).

## Experimentell: `rdc ops` (Lokale VMs)

`rdc ops` verwaltet einen lokalen VM-Cluster auf der Workstation:

```bash
rdc ops setup              # Voraussetzungen installieren (KVM oder QEMU)
rdc ops up --basic         # Einen minimalen Cluster starten
rdc ops status             # VM-Status prüfen
rdc ops ssh --vm-id 1  # SSH in die Bridge-VM
rdc ops ssh --vm-id 1 -c hostname  # Einen Befehl auf der Bridge-VM ausführen
rdc ops down               # Cluster zerstören
```

> Läuft über den lokalen Adapter.

Diese Befehle laufen lokal, nicht über SSH. Siehe [Experimentelle VMs](/de/docs/experimental-vms) für die vollständige Dokumentation.

## Hinweis zum Rediaccfile

Ein `Rediaccfile` startet und stoppt seine Dienste mit `renet compose -- ...`, einem Befehl des Rediacc-Agenten. Rediaccfile-Funktionen laufen auf dem Server, wo der Agent bereits installiert ist, sodass dieselbe Datei auf jeder Maschine funktioniert.

Von der Workstation aus starten und stoppen Sie Workloads mit `rdc repo up` und `rdc repo down`.
