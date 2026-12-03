---
title: Architektur
description: "Wie Rediacc funktioniert: die Aufteilung in rdc und renet, isolierte Docker-Daemons pro Repository und wo der Zustand liegt"
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: de
sourceHash: "1c3bbab113f92902"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Architektur

Rediacc besteht aus zwei Werkzeugen, die über SSH miteinander sprechen: `rdc` auf der Workstation des Operators und `renet` auf jedem Server. Diese Seite zeigt, wie sie die Arbeit aufteilen, wie Repositories isoliert werden und wo die Konfiguration liegt.

## Gesamtaufbau

Der Datenverkehr läuft aus dem Internet über einen Reverse-Proxy in isolierte Docker-Daemons, die jeweils auf verschlüsseltem Speicher liegen.

![Full Stack Architecture](/img/arch-full-stack.svg)

Jedes Repository erhält einen eigenen Docker-Daemon, ein eigenes Loopback-IP-Subnetz (ein /26 mit 64 Adressen) und ein LUKS-verschlüsseltes BTRFS-Volume. Ein Route-Server erkennt laufende Container über alle Daemons hinweg und speist das Routing in Traefik ein.

## Zwei Werkzeuge

![Two-Tool Architecture](/img/arch-two-tool.svg)

- **rdc** läuft unter macOS, Linux oder Windows. Es liest die lokale Config, verbindet sich per SSH mit Servern und ruft renet auf.
- **renet** läuft mit Root-Rechten auf dem Server. Es verwaltet verschlüsselte Disk-Images, Docker-Daemons, die Dienst-Orchestrierung und den Reverse-Proxy.

Jeder `rdc`-Befehl wird zu einem SSH-Aufruf, der renet auf dem Server ausführt, sodass man sich nicht von Hand per SSH anmelden muss. Eine Faustregel, welches Werkzeug wann passt, steht unter [rdc vs renet](/de/docs/rdc-vs-renet). Für einen lokalen Testcluster siehe [Experimentelle VMs](/de/docs/experimental-vms).

## Der Benutzer rediacc

`rdc machine setup` legt einen Systembenutzer `rediacc` an (UID 7111, Shell `/sbin/nologin`), dem die Repository-Dateien gehören und der Rediaccfile-Funktionen ausführt. Niemand meldet sich damit an. `rdc` verbindet sich als der konfigurierte SSH-Benutzer (zum Beispiel `deploy`), und renet führt die Repository-Arbeit über `sudo` als `rediacc` aus.

1. Der SSH-Benutzer braucht `sudo`-Rechte.
2. Alle Repository-Daten gehören `rediacc`, welcher SSH-Benutzer sie auch verwaltet.
3. `up()` und `down()` in einem Rediaccfile laufen als `rediacc`.

## Docker-Isolation

Wenn ein Repository eingebunden wird, startet renet dafür einen eigenen Docker-Daemon mit einem eigenen Socket, der nach der Netzwerk-ID des Repositorys benannt ist:

```
/var/run/rediacc/net-2816/docker-2816.sock
```

- Container verschiedener Repositories können einander nicht sehen.
- Jedes Repository hat seinen eigenen Image-Cache, eigene Netzwerke und eigene Volumes.
- Der Docker-Daemon des Hosts, falls vorhanden, bleibt getrennt.

Rediaccfile-Funktionen erhalten `DOCKER_HOST` automatisch auf den richtigen Socket gesetzt. Die Daten des Daemons liegen im verschlüsselten Mount des Repositorys und sind damit vom Host und von anderen Repositories isoliert.

Ein KI-Agent, der mit `rdc term connect <repo>` in ein Repository wechselt, erhält dieselbe Isolation: eine unprivilegierte `rediacc`-Sitzung in einem eigenen Mount-Namespace, begrenzt auf diesen einen Daemon. Der Fork-first-Workflow ergänzt einen Copy-on-Write-Fork pro Aufgabe, sodass der Agent nie ein Grand-Repository (Produktion) berührt. Siehe [Sicherheit & Schutzmaßnahmen für KI-Agenten](/de/docs/ai-agents-safety).

## Konfigurationsstruktur

Der gesamte Zustand der CLI ist eine JSON-Datei unter `~/.config/rediacc/`, etwa `rediacc.json`. Die Standard-Config wird bei der ersten Nutzung angelegt, und `rdc config init <name>` erstellt eine benannte. Direktes SSH braucht keinen externen Dienst. Die optionale [verschlüsselte Config-Synchronisierung](/de/docs/config-storage) speichert dieselbe Datei pro Team. Felder, Bereiche und sicheres Bearbeiten stehen unter [Konfigurationsstruktur](/de/docs/architecture-config).

## Weitere Details

- [Speicher und Verschlüsselung](/de/docs/architecture-storage), LUKS-Repositories, Speicher-Backends und Kubernetes-Repositories
- [Konfigurationsstruktur](/de/docs/architecture-config), die Config-Datei und wie man sie bearbeitet

## Verwandte Themen

- [rdc vs renet](/de/docs/rdc-vs-renet)
- [Server-Referenz](/de/docs/server-reference)
- [Sicherheitsmodell](/de/docs/security-model)
