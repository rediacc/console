---
title: "Autostart vid uppstart"
description: "Montera repositoryn och starta deras tjänster automatiskt när en maskin startar."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: sv
sourceHash: "9bc1fad33a3b86cb"
---

# Autostart vid uppstart

Utan autostart måste repositoryn monteras och startas för hand efter att en maskin har startats om. Med autostart aktiverad monterar maskinen repositoryt, startar dess Docker-daemon och kör `up()` vid uppstarten. Vid avstängningen kör den `down()`, stoppar daemonerna och stänger de krypterade volymerna.

När du aktiverar autostart sparas en nyckelfil för repositoryt på maskinens disk. Den som har root-åtkomst till maskinen kan då montera repositoryt utan disknyckeln. Väg först den risken mot din hotmodell.

## Aktivera och stäng av

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

Disknyckeln fortsätter att fungera medan autostart är på. När du stänger av autostart tas den sparade nyckeln bort.

## Efter en överföring mellan maskiner

Efter `repo push`, `repo pull` eller en migrering stämmer nyckelfilen på den nya maskinen inte längre. När autostart är aktiverad upptäcker `rdc repo up` det, återskapar nyckelfilen och skriver ut `Refreshing keyfile credential for <guid>`. Disknyckeln ändras aldrig. När autostart är av hoppas kontrollen över, och ett fel stoppar inte driftsättningen.

## Återhämtning efter uppstart

En återkommande avstämning får igång repositoryn som stannar efter uppstarten. Se [Autostart och återhämtning](/sv/docs/autostart-recovery).

## Relaterat

- [Tjänster](/sv/docs/services)
- [Autostart och återhämtning](/sv/docs/autostart-recovery)
- [Repositoryn](/sv/docs/repositories)
