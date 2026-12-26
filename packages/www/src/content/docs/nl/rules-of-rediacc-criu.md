---
title: "Regels voor live migratie"
description: "Het geheugen van containers wordt in deze versie niet opgeslagen: wat --checkpoint doet, en wat dat voor een app betekent."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: nl
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Regels voor live migratie

> Het geheugen van draaiende containers wordt in deze versie niet opgeslagen en niet teruggezet. Elke app start vanaf zijn schijf.

| Opdracht | Effect |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Geweigerd in deze versie. De app start vanaf zijn schijf. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Geweigerd in deze versie. De app start vanaf zijn schijf. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Geweigerd in deze versie. De app start vanaf zijn schijf. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Geweigerd in deze versie. De app start vanaf zijn schijf. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Geweigerd in deze versie. De app start vanaf zijn schijf. |
| `rdc repo up <repo> --skip-checkpoint` | Geen effect in deze versie: de app start altijd vanaf zijn schijf. |
| `renet hub start --checkpoint` en het label `rediacc.hub.checkpoint` | Geen effect in deze versie: een inactieve container wordt verwijderd en de werkruimte blijft bestaan. |
| Het label `rediacc.checkpoint=true` | Geen effect in deze versie: het slaat niets op en geeft de container geen extra rechten. Bij het starten van de app wordt dat gemeld. |

## Wat dit voor een app betekent

- **Het geheugen eindigt bij een stop.** Wat een container alleen in het geheugen heeft, is weg na een stop, een verplaatsing of een start op een andere machine, en een fork krijgt het niet. Bewaar in een volume alles wat behouden moet blijven.
- **Ook verbindingen eindigen.** Elke blijvende verbinding (databasepools, websockets, wachtrijen) moet vanzelf opnieuw verbinding maken. Gebruik bibliotheken die dat doen.
- **Een kopie van een draaiende app** bevat wat op dat moment op de schijf staat, zoals na een stroomuitval. Stop eerst de app voor een kopie die alles bevat.
- **Rechten.** Een dienst die voor zichzelf een capability zoals `NET_ADMIN` nodig heeft, noemt die in zijn compose-bestand met `cap_add`. Welke worden geaccepteerd, staat bij [Capability-labels](/nl/docs/services-privileges#capability-labels).
- **Het herstartbeleid** wordt automatisch beheerd. Laat het met rust.
- **Adressen.** Verbind met andere diensten via de dienstnaam, niet via DNS-namen van Docker.

## Geheugen dat een eerdere versie heeft opgeslagen

Een app kan nog geheugen bevatten dat een eerdere versie heeft opgeslagen. De volgende start gebruikt het niet: die zet het in het volume opzij, en de app start vanaf zijn schijf. Bij de start wordt de opdracht genoemd die het verwijdert.

## Gerelateerd

- [Regels van Rediacc](/nl/docs/rules-of-rediacc)
- [Back-up en herstel](/nl/docs/backup-restore)
- [Repository's](/nl/docs/repositories)
- [Tutorial over live migratie](/nl/docs/tutorial-live-migration)
