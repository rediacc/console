---
title: "Fehlerbehebung: Distributionen"
description: "SELinux- und AppArmor-Ablehnungen, Fehler des Paketmanagers und ein fehlendes Kernel-Modul auf unterstützten Server-Betriebssystemen beheben."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.1
language: de
sourceHash: "7653baa98969ef41"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Fehlerbehebung: Distributionen

Die unterstützten Server-Betriebssysteme sind Ubuntu 24.04, Debian 13, Fedora 43, openSUSE Leap 16.0 und Oracle Linux 10 ([Anforderungen](/de/docs/requirements)). Sie unterscheiden sich in Sicherheitsrichtlinie und Paketmanager. Die meisten Setups funktionieren unverändert, die folgenden Fälle behandeln die Ausnahmen.

## SELinux-Ablehnungen

Fedora 43 und Oracle Linux 10 betreiben SELinux im Modus enforcing. Das Setup installiert keine eigene Richtlinie. Scheitert das Setup mit Zugriffsverweigerungen, finden Sie sie im Audit-Log:

```bash
sudo ausearch -m AVC -ts recent | head -40
```

Nennt eine Ablehnung einen Dateipfad, vergeben Sie das Label mit `restorecon -v /path` neu, statt SELinux zu deaktivieren. Um SELinux vorübergehend als Ursache auszuschließen, führen Sie `sudo setenforce 0` aus und danach `sudo setenforce 1`, sobald das neue Label hält.

## AppArmor-Ablehnungen

Ubuntu 24.04 und openSUSE Leap 16.0 betreiben AppArmor. Wird ein Container blockiert, suchen Sie die Ablehnung:

```bash
dmesg | grep -i apparmor
sudo aa-status
```

Ein Dienst, den das Profil blockiert, kann in seiner Compose-Datei `security_opt: [apparmor=unconfined]` angeben. Er läuft dann ohne diesen Schutz, tun Sie das also nur, wenn nichts anderes hilft. Siehe [Regeln von Rediacc](/de/docs/rules-of-rediacc).

## Fehler des Paketmanagers

| OS | Fehler | Lösung |
|---|---|---|
| Ubuntu, Debian | `File has unexpected size ... Mirror sync in progress?` | Ein Cache hinkt kurz hinterher. Wiederholen Sie `apt-get update` nach etwa 15 Sekunden |
| Fedora, Oracle Linux | `nothing provides rediacc-cli` | Veraltete Repository-Metadaten. Führen Sie `sudo dnf clean all && sudo dnf makecache` aus |
| openSUSE | `Repository 'rediacc' needs to be refreshed.` | Führen Sie einmal `sudo zypper refresh rediacc` aus |

## Ein Kernel-Modul fehlt

Unter RHEL 10, Rocky Linux 10 und AlmaLinux 10 bricht `rdc machine setup` mit einer Meldung ab, die `failed to load` und `module` enthält. Ein Kernel-Modul, das Rediacc für seinen Speicher braucht, fehlt.

Der Standard-Kernel von RHEL 10 wird ohne dieses Modul ausgeliefert, was eine Entscheidung der Distribution ist und kein Fehler von Rediacc. Nutzen Sie stattdessen Oracle Linux 10: Sein Standard-Kernel Unbreakable Enterprise Kernel enthält es. Siehe [Anforderungen](/de/docs/requirements).

## Verwandte Themen

- [Fehlerbehebung](/de/docs/troubleshooting)
- [Anforderungen](/de/docs/requirements)
