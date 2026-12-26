---
title: "Sicherheitsregeln"
description: "Verschlüsselung, Zugangsdaten, Sandboxing und Host-Sicherheitsrichtlinien für Rediacc-Repositories."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 5.3
language: de
sourceHash: "92afe2bc30b4bc06"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# Sicherheitsregeln

Repositories sind im Ruhezustand verschlüsselt und voneinander isoliert. Einige Folgen betreffen die Arbeit von Anwendungen und Operatoren und sind hier gesammelt.

## Verschlüsselung und Zugangsdaten

- **Verschlüsselung ist Pflicht** bei Standard-Repositories, und jedes Repository hat einen eigenen Schlüssel.
- **Zugangsdaten liegen in der CLI-Config**, bei der Standard-Config in `~/.config/rediacc/rediacc.json`. Der Verlust der Config bedeutet den Verlust des Zugriffs auf verschlüsselte Volumes, sichern Sie sie also.
- **Checken Sie nie Zugangsdaten ein.** Nutzen Sie `env_file`, Secrets pro Repository (siehe [Repositories](/de/docs/repositories-secrets)) und in `up()` erzeugte Secrets.
- **Isolation.** Docker-Daemon, Netzwerk und Speicher jedes Repositorys sind von jedem anderen Repository auf der Maschine getrennt.

## Sandbox

KI-Agenten arbeiten standardmäßig nur im Fork-Modus. Jedes Repository hat einen eigenen SSH-Schlüssel, und jede Verbindung ist sandboxed: Andere Repositories sind nicht lesbar, Schreibvorgänge im Home-Verzeichnis gelten pro Repository, und der Kernel setzt die Grenze durch.

`sudo` scheitert in einer Sandbox mit `no new privileges flag is set`. Das ist beabsichtigt: Die Sandbox verbietet Rechteerweiterung, und der Eigentümer des Repositorys hat im Repository bereits jede nötige Berechtigung. Führen Sie privilegierte Host-Arbeit außerhalb der Sandbox aus oder aus `up()` in einem Rediaccfile, das über `rdc repo up` bereitgestellt wird.

## Host-Sicherheitsrichtlinien

`rdc machine setup` installiert keine eigene SELinux-Richtlinie und kein eigenes AppArmor-Profil. Container laufen auf jedem unterstützten OS unter der Standardrichtlinie des Hosts. Hosts, die auf Container-Ebene eine strengere Einschränkung brauchen, müssen sie vor dem Deployment konfigurieren.

| OS | Standardrichtlinie |
|----|----------------|
| Ubuntu 24.04, openSUSE Leap 16.0 | AppArmor mit dem Standard-Docker-Container-Profil |
| Fedora 43, Oracle Linux 10 | SELinux enforcing, Standard-Container-Kontext, keine zusätzliche Richtlinie |
| Debian 13 | AppArmor verfügbar, aber nicht für alle Domains durchgesetzt, das Docker-Profil gilt weiterhin |

Die einzige Ausnahme ist ein Container mit dem Label `rediacc.checkpoint=true`, der ohne AppArmor-Einschränkung läuft (siehe [Regeln für die Live-Migration](/de/docs/rules-of-rediacc-criu)). Scheitert das Setup mit SELinux-Ablehnungen, siehe [Fehlerbehebung](/de/docs/troubleshooting).

## Verwandte Themen

- [Regeln von Rediacc](/de/docs/rules-of-rediacc)
- [Anforderungen](/de/docs/requirements)
- [Sicherheitsmodell](/de/docs/security-model)
