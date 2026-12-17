---
title: Unterstützte Systeme und Checkpoint-Limits
description: Unterstützte Betriebssysteme, Kernel-Anforderungen und die Einschränkungen von Checkpoint und Wiederherstellung.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.3
language: de
sourceHash: "1124f8ffe8c1acd4"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Unterstützte Systeme und Checkpoint-Limits

Remote-Maschinen müssen eines der unten genannten, in der CI getesteten Systeme und einen Kernel **ab 6.1** betreiben. Das Setup lehnt ältere Kernel mit einem klaren Fehler ab. Die Liste entspricht den [Anforderungen](/de/docs/requirements).

## Unterstützte Betriebssysteme

| OS | Mindestversion | Standard-Kernel |
|---|---|---|
| Ubuntu | 24.04 LTS (empfohlen) | 6.8 |
| Debian | 13 (Trixie); 12 funktioniert auch | 6.12 (6.1 bei Debian 12) |
| Fedora | 43 | 6.12 |
| openSUSE Leap | 16.0 | 6.4+ |
| Oracle Linux | 10 (UEK) | UEK 7+ |

Kernel 6.1 bringt Speicherverbesserungen, die für große Datastores zählen, und er ist für die Netzwerkisolation erforderlich, die Repositories trennt. Rocky Linux 10 und RHEL 10 werden nicht unterstützt, weil ihr Standard-Kernel ohne ein Speichermodul ausgeliefert wird, das Rediacc benötigt. Oracle Linux 10 funktioniert, weil sein Unbreakable Enterprise Kernel es enthält.

Alle fünf Systeme bieten die Kernel-Funktionen, die Rediacc benötigt, darunter cgroups v2. Landlock ist erforderlich: Rediacc lehnt Shells mit Repository-Schlüsseln und Übertragungen ab, wenn die Sandbox-Prüfung es nicht als verfügbar meldet. Vier Systeme aktivieren Landlock standardmäßig. Bei Oracle Linux 10 muss es zur Boot-Liste `lsm=` hinzugefügt werden. Siehe [Anforderungen](/de/docs/requirements).

## Limits bei Checkpoint und Wiederherstellung

Live-Migration mit CRIU unterliegt diesen Einschränkungen:

- **Opt-in.** Nur Container mit dem Label `rediacc.checkpoint=true` werden per Checkpoint gesichert. Datenbanken und zustandslose Dienste starten bei der Wiederherstellung neu.
- **Kernel.** Linux 6.1 oder neuer auf beiden Maschinen.
- **Host-Netzwerk.** Container mit benutzerdefinierten Netzwerkkonfigurationen lassen sich nicht per Checkpoint sichern.
- **Speicher.** Der Checkpoint ist so groß wie der residente Speicher des Prozesses. Ein Prozess, der 4 GB cacht, erzeugt einen Checkpoint von 4 GB.
- **TCP-Verbindungen.** Aktive Verbindungen bleiben nicht erhalten. Der wiederhergestellte Prozess sieht geschlossene Sockets und muss sich neu verbinden.
- **Live-Fork auf derselben Maschine.** `rdc repo fork <name> --tag <tag> --checkpoint` gefolgt von `rdc repo up` funktioniert, während das Original läuft. Wiederhergestellte Prozesse werden von den Adressen des Originals auf die des Forks umgeleitet, und die erste Wiederverwendung einer wiederhergestellten TCP-Verbindung schlägt weiterhin fehl.

## Verwandte Themen

- [Anforderungen](/de/docs/requirements)
- [Limits & Kontingente](/de/docs/limits)
