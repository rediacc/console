---
title: "Regeln für die Live-Migration"
description: "Der Arbeitsspeicher von Containern wird in dieser Version nicht gesichert: was --checkpoint macht und was das für eine App bedeutet."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: de
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Regeln für die Live-Migration

> Der Arbeitsspeicher laufender Container wird in dieser Version weder gesichert noch zurückgespielt. Jede App startet von ihrem Datenträger aus.

| Befehl | Wirkung |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Wird in dieser Version abgelehnt. Die App startet von ihrem Datenträger aus. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Wird in dieser Version abgelehnt. Die App startet von ihrem Datenträger aus. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Wird in dieser Version abgelehnt. Die App startet von ihrem Datenträger aus. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Wird in dieser Version abgelehnt. Die App startet von ihrem Datenträger aus. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Wird in dieser Version abgelehnt. Die App startet von ihrem Datenträger aus. |
| `rdc repo up <repo> --skip-checkpoint` | Ohne Wirkung in dieser Version: Die App startet immer von ihrem Datenträger aus. |
| `renet hub start --checkpoint` und das Label `rediacc.hub.checkpoint` | Ohne Wirkung in dieser Version: Ein Container im Leerlauf wird entfernt, und sein Workspace bleibt erhalten. |
| Das Label `rediacc.checkpoint=true` | Ohne Wirkung in dieser Version: Es sichert nichts und gibt dem Container keine zusätzlichen Rechte. Beim Start der App wird das gemeldet. |

## Was das für eine App bedeutet

- **Mit einem Stopp geht der Inhalt des Arbeitsspeichers verloren.** Was ein Container nur im Arbeitsspeicher hält, ist nach einem Stopp, einem Umzug oder einem Start auf einer anderen Maschine weg, und auch ein Fork erhält es nicht. Bewahren Sie alles, was erhalten bleiben muss, in einem Volume auf.
- **Auch Verbindungen enden.** Jede dauerhafte Verbindung (Datenbank-Pools, Websockets, Queues) muss sich selbst neu verbinden. Nutzen Sie Bibliotheken, die das tun.
- **Eine Kopie einer laufenden App** enthält, was in diesem Moment auf dem Datenträger steht, wie nach einem Stromausfall. Für eine Kopie, die alles enthält, stoppen Sie zuerst die App.
- **Rechte.** Ein Dienst, der für sich selbst eine Capability wie `NET_ADMIN` braucht, nennt sie in seiner Compose-Datei mit `cap_add`. Welche akzeptiert werden, steht unter [Capability-Labels](/de/docs/services-privileges#capability-labels).
- **Neustart-Richtlinien** werden automatisch verwaltet. Lassen Sie sie in Ruhe.
- **Adressen.** Verbinden Sie sich mit anderen Diensten über den Dienstnamen, nicht über Docker-DNS-Namen.

## Arbeitsspeicher, den eine frühere Version gesichert hat

Eine App kann noch Arbeitsspeicher-Inhalte enthalten, die eine frühere Version gesichert hat. Der nächste Start verwendet sie nicht: Er legt sie im Volume beiseite, und die App startet von ihrem Datenträger aus. Der Start nennt den Befehl, der sie löscht.

## Verwandte Themen

- [Regeln von Rediacc](/de/docs/rules-of-rediacc)
- [Backup & Wiederherstellung](/de/docs/backup-restore)
- [Repositories](/de/docs/repositories)
- [Tutorial zur Live-Migration](/de/docs/tutorial-live-migration)
