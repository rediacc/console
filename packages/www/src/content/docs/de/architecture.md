---
title: Architektur
description: "Was Rediacc jedem Repository bietet: die CLI und der Server-Agent, ein isolierter Docker-Daemon und eigene Verschlüsselung pro Repository und wo die Konfiguration liegt"
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: de
sourceHash: "0044f3aacab2aaa9"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Architektur

Rediacc besteht aus zwei Teilen, die über SSH miteinander sprechen: der `rdc`-CLI auf der Workstation des Operators und dem Rediacc-Agenten auf jedem Server. Diese Seite zeigt, wie sie die Arbeit aufteilen, welche Isolation jedes Repository erhält und wo die Konfiguration liegt.

## Gesamtaufbau

Der Datenverkehr läuft aus dem Internet über einen Reverse-Proxy zu den Repositories auf einem Server. Jedes Repository ist eine eigene, isolierte Einheit:

- **Ein eigener Docker-Daemon.** Container, Images, Netzwerke und Volumes gehören zu genau einem Repository.
- **Ein eigener privater Adressbereich.** Jeder Dienst erhält eine eigene Adresse, und Container verschiedener Repositories können einander nicht erreichen.
- **Ein eigener Verschlüsselungsschlüssel.** Das Repository ist im Ruhezustand verschlüsselt, und der Schlüssel wird in der Config des Kunden aufbewahrt.

Der Reverse-Proxy (Traefik) erkennt laufende Container über alle Repositories hinweg und leitet öffentlichen Datenverkehr an sie weiter, ganz ohne manuelle Proxy-Konfiguration. Siehe [Netzwerk](/de/docs/networking).

## Zwei Werkzeuge

- **rdc** läuft unter macOS, Linux oder Windows. Es liest die lokale Config, verbindet sich per SSH mit Servern und steuert den Rediacc-Agenten.
- **Der Rediacc-Agent** läuft mit Root-Rechten auf dem Server. Er verwaltet verschlüsselte Repositories, ihre Docker-Daemons, die Dienst-Orchestrierung und den Reverse-Proxy. `rdc` installiert ihn und hält ihn aktuell.

Jeder `rdc`-Befehl erledigt seine Arbeit über SSH, sodass man sich nicht von Hand per SSH anmelden muss. Eine Faustregel zu den beiden Teilen steht unter [Die CLI und der Server-Agent](/de/docs/cli-and-server-agent). Für einen lokalen Testcluster siehe [Experimentelle VMs](/de/docs/experimental-vms).

## Der Benutzer rediacc

`rdc machine setup` legt einen Systembenutzer `rediacc` an, dem die Repository-Dateien gehören und der Rediaccfile-Funktionen ausführt. Niemand meldet sich damit an. `rdc` verbindet sich als der konfigurierte SSH-Benutzer (zum Beispiel `deploy`), und die Repository-Arbeit läuft als `rediacc`.

1. Der SSH-Benutzer braucht `sudo`-Rechte.
2. Alle Repository-Daten gehören `rediacc`, welcher SSH-Benutzer sie auch verwaltet.
3. `up()` und `down()` in einem Rediaccfile laufen als `rediacc`.

## Docker-Isolation

Wenn ein Repository startet, erhält es einen eigenen Docker-Daemon:

- Container verschiedener Repositories können einander nicht sehen.
- Jedes Repository hat seinen eigenen Image-Cache, eigene Netzwerke und eigene Volumes.
- Der Docker-Daemon des Hosts, falls vorhanden, bleibt getrennt.

Rediaccfile-Funktionen und Repository-Shells erreichen automatisch den richtigen Daemon, `DOCKER_HOST` ist bereits gesetzt. Die Daten des Daemons liegen im verschlüsselten Repository und sind damit vom Host und von anderen Repositories isoliert.

Ein KI-Agent, der mit `rdc term connect <repo>` in ein Repository wechselt, erhält dieselbe Isolation: eine unprivilegierte `rediacc`-Sitzung, beschränkt auf dieses Repository und seinen einen Daemon. Der Fork-first-Workflow gibt jeder Aufgabe einen eigenen Fork, sodass der Agent nie ein Grand-Repository (Produktion) berührt. Siehe [Sicherheit & Schutzmaßnahmen für KI-Agenten](/de/docs/ai-agents-safety).

## Konfigurationsstruktur

Der gesamte Zustand der CLI ist eine JSON-Datei unter `~/.config/rediacc/`, etwa `rediacc.json`. Die Standard-Config wird bei der ersten Nutzung angelegt, und `rdc config init <name>` erstellt eine benannte. Direktes SSH braucht keinen externen Dienst. Die optionale [verschlüsselte Config-Synchronisierung](/de/docs/config-storage) speichert dieselbe Datei pro Team. Ihre Abschnitte und das sichere Bearbeiten stehen unter [Konfigurationsstruktur](/de/docs/architecture-config).

## Weitere Details

- [Speicher und Verschlüsselung](/de/docs/architecture-storage), verschlüsselte Repositories, Speicher-Backends und Kubernetes-Repositories
- [Konfigurationsstruktur](/de/docs/architecture-config), die Config-Datei und wie man sie bearbeitet

## Verwandte Themen

- [Die CLI und der Server-Agent](/de/docs/cli-and-server-agent)
- [Server-Referenz](/de/docs/server-reference)
- [Sicherheitsmodell](/de/docs/security-model)
