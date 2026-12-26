---
title: "Regeln für die Live-Migration"
description: "Was rdc in dieser Version mit --checkpoint und --skip-checkpoint macht und was die Option bisher vorausgesetzt hat."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: de
sourceHash: "9bf150bef905c00f"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Regeln für die Live-Migration

> `--checkpoint` wird in dieser Version nicht akzeptiert. Die App startet von ihrem Datenträger aus. Diese Seite beschreibt, was in einer späteren Version zurückkommen könnte.

| Befehl | Wirkung |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Wird in dieser Version abgelehnt. Die App startet von ihrem Datenträger aus. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Wird in dieser Version abgelehnt. Die App startet von ihrem Datenträger aus. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Wird in dieser Version abgelehnt. Die App startet von ihrem Datenträger aus. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Wird in dieser Version abgelehnt. Die App startet von ihrem Datenträger aus. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Wird in dieser Version abgelehnt. Die App startet von ihrem Datenträger aus. |
| `rdc repo up <repo> --skip-checkpoint` | Ohne Wirkung in dieser Version: Die App startet immer von ihrem Datenträger aus. |

## In einer späteren Version

Die Option könnte in einer späteren Version zurückkommen. Folgendes hat sie bisher vorausgesetzt.

Checkpoint und Wiederherstellung (CRIU) sichert den Speicherzustand laufender Container, damit sie dort weitermachen, wo sie gestoppt wurden, auf derselben oder einer anderen Maschine. Es ist pro Container ein Opt-in, und Anwendungen müssen die Verbindungsabbrüche vertragen, die eine Wiederherstellung verursacht.

### Mit einem Label zustimmen

Fügen Sie `rediacc.checkpoint=true` zu jedem Container hinzu, dessen Prozesszustand erhalten bleiben soll. Container ohne das Label, etwa Datenbanken und Caches, starten neu und erholen sich über ihre eigenen Mechanismen (ein Write-ahead-Log oder eine Append-only-Datei). CRIU wird von `rdc machine setup` installiert.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Setzen Sie CRIU-Capabilities nicht von Hand. `renet compose` ergänzt das Minimum, das ein gelabelter Container braucht: einige zusätzliche Capabilities, keine AppArmor-Einschränkung und den Benutzer-Namespace des Hosts. Container ohne das Label behalten die strengere Standardhaltung. Das Standard-Seccomp-Profil von Docker bleibt bestehen.

### Checkpoint-Abläufe

`repo up` stellt Checkpoint-Daten automatisch wieder her, wenn sie existieren. Das Speicherabbild wird nur dann zurückgespielt, wenn seit seiner Erstellung nichts auf dem Datenträger gelaufen ist. Andernfalls startet die App von ihrem Datenträger aus, und rdc meldet das. Die Wiederherstellung folgt dem Compose-`depends_on`: Datenbanken starten und werden zuerst gesund, danach werden gelabelte Anwendungs-Container wiederhergestellt.

Wiederhergestellte Prozesse, die die Adressen des Originals halten, erreichen stattdessen die eigenen Dienste des Forks, sodass sie die Daten des Forks nutzen und nie die des Originals.

### Anwendungen schreiben, die eine Wiederherstellung überstehen

- **TCP-Verbindungen sind nach einer Wiederherstellung veraltet.** Kein unterstützter Ablauf bewahrt aufgebaute Verbindungen, daher muss jede dauerhafte Verbindung (Datenbank-Pools, Websockets, Queues) `ECONNRESET` behandeln und sich neu verbinden.
- Nutzen Sie Connection-Pool-Bibliotheken, die sich automatisch neu verbinden.
- Ergänzen Sie ein Sicherheitsnetz für Fehler veralteter Sockets, die aus dem Inneren von Bibliotheken kommen, etwa einen `uncaughtException`-Handler in Node.js.
- Lassen Sie Neustart-Richtlinien in Ruhe. Sie werden automatisch verwaltet.
- Verbinden Sie sich mit anderen Diensten über den Dienstnamen, nicht über Docker-DNS-Namen.

Das [Heartbeat-Template](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) ist eine Referenzimplementierung.

### Limits bei Checkpoint und Wiederherstellung

Für Checkpoints gelten diese Einschränkungen:

- **Kernel.** Linux 6.1 oder neuer auf beiden Maschinen.
- **Host-Netzwerk.** Container mit benutzerdefinierten Netzwerkkonfigurationen lassen sich nicht per Checkpoint sichern.
- **Speicher.** Der Checkpoint ist so groß wie der residente Speicher des Prozesses. Ein Prozess, der 4 GB cacht, erzeugt einen Checkpoint von 4 GB.
- **Live-Fork auf derselben Maschine.** `rdc repo fork <name> --tag <tag> --checkpoint` gefolgt von `rdc repo up` funktioniert, während das Original läuft. Wiederhergestellte Prozesse werden von den Adressen des Originals auf die des Forks umgeleitet, und die erste Wiederverwendung einer wiederhergestellten TCP-Verbindung schlägt weiterhin fehl.

## Verwandte Themen

- [Regeln von Rediacc](/de/docs/rules-of-rediacc)
- [Backup & Wiederherstellung](/de/docs/backup-restore)
- [Repositories](/de/docs/repositories)
- [Tutorial zur Live-Migration](/de/docs/tutorial-live-migration)
