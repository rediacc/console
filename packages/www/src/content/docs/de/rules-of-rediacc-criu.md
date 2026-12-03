---
title: "Regeln für die Live-Migration"
description: "Container für Checkpoint und Wiederherstellung kennzeichnen und Anwendungen schreiben, die eine Wiederherstellung überstehen."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: de
sourceHash: "74182c661afa2aca"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Regeln für die Live-Migration

Checkpoint und Wiederherstellung (CRIU) sichert den Speicherzustand laufender Container, damit sie dort weitermachen, wo sie gestoppt wurden, auf derselben oder einer anderen Maschine. Es ist pro Container ein Opt-in, und Anwendungen müssen die Verbindungsabbrüche vertragen, die eine Wiederherstellung verursacht.

## Mit einem Label zustimmen

Fügen Sie `rediacc.checkpoint=true` zu jedem Container hinzu, dessen Prozesszustand erhalten bleiben soll. Container ohne das Label, etwa Datenbanken und Caches, starten neu und erholen sich über ihre eigenen Mechanismen (ein Write-ahead-Log oder eine Append-only-Datei). CRIU wird von `rdc machine setup` installiert.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Setzen Sie CRIU-Capabilities nicht von Hand. `renet compose` ergänzt das Minimum, das ein gelabelter Container braucht: einige zusätzliche Capabilities, keine AppArmor-Einschränkung und den Benutzer-Namespace des Hosts. Container ohne das Label behalten die strengere Standardhaltung. Das Standard-Seccomp-Profil von Docker bleibt bestehen.

## Checkpoint-Abläufe

| Befehl | Wirkung |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Sichert den Prozesszustand vor dem Stoppen. Das nächste `repo up` stellt ihn wieder her. Das ist der Hauptablauf auf derselben Maschine. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Erfasst Speicher- und Plattenzustand gelabelter Container und überträgt das Volume. Wiederherstellung auf dem Ziel. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Klont den Zustand des laufenden Originals in einen Fork. Das `repo up` des Forks stellt ihn wieder her, während das Original weiterläuft. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Verschiebt ein Repository mit seinem Prozesszustand. |
| `rdc repo up <repo> --skip-checkpoint` | Ignoriert den gesicherten Zustand und startet neu. |

`repo up` stellt Checkpoint-Daten automatisch wieder her, wenn sie existieren. Die Wiederherstellung folgt dem Compose-`depends_on`: Datenbanken starten und werden zuerst gesund, danach werden gelabelte Anwendungs-Container wiederhergestellt.

Wiederhergestellte Prozesse, die die Loopback-Adressen des Originals halten, werden auf die eigenen Adressen des Forks umgeleitet, sodass sie die Daten des Forks nutzen und nie die des Originals.

## Anwendungen schreiben, die eine Wiederherstellung überstehen

- **TCP-Verbindungen sind nach einer Wiederherstellung veraltet.** Kein unterstützter Ablauf bewahrt aufgebaute Verbindungen, daher muss jede dauerhafte Verbindung (Datenbank-Pools, Websockets, Queues) `ECONNRESET` behandeln und sich neu verbinden.
- Nutzen Sie Connection-Pool-Bibliotheken, die sich automatisch neu verbinden.
- Ergänzen Sie ein Sicherheitsnetz für Fehler veralteter Sockets, die aus dem Inneren von Bibliotheken kommen, etwa einen `uncaughtException`-Handler in Node.js.
- Lassen Sie Neustart-Richtlinien in Ruhe. Sie werden automatisch verwaltet.
- Verbinden Sie sich mit anderen Diensten über den Dienstnamen, nicht über Docker-DNS-Namen.

Das [Heartbeat-Template](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) ist eine Referenzimplementierung.

## Verwandte Themen

- [Regeln von Rediacc](/de/docs/rules-of-rediacc)
- [Backup & Wiederherstellung](/de/docs/backup-restore)
- [Repositories](/de/docs/repositories)
- [Tutorial zur Live-Migration](/de/docs/tutorial-live-migration)
