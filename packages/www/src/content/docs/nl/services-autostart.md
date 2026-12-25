---
title: "Autostart bij het opstarten"
description: "Koppel repository's en start hun diensten automatisch wanneer een machine opstart."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: nl
sourceHash: "9bc1fad33a3b86cb"
---

# Autostart bij het opstarten

Zonder autostart moet u repository's na een herstart van de machine handmatig aankoppelen en starten. Met autostart ingeschakeld koppelt de machine bij het opstarten de repository aan, start de Docker-daemon ervan en voert `up()` uit. Bij het afsluiten voert ze `down()` uit, stopt de daemons en sluit de versleutelde volumes.

Als u autostart inschakelt, wordt er een sleutelbestand voor de repository op de schijf van de machine opgeslagen. Iedereen met roottoegang tot de machine kan de repository dan zonder de schijfsleutel aankoppelen. Weeg dat eerst af tegen uw dreigingsmodel.

## Inschakelen en uitschakelen

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

De schijfsleutel blijft werken terwijl autostart aan staat. Uitschakelen verwijdert de opgeslagen sleutel.

## Na een overdracht tussen machines

Na `repo push`, `repo pull` of een migratie klopt het sleutelbestand op de nieuwe machine niet meer. Als autostart is ingeschakeld, merkt `rdc repo up` dat en maakt het sleutelbestand opnieuw aan, met de melding `Refreshing keyfile credential for <guid>`. De schijfsleutel wordt nooit gewijzigd. Als autostart uit staat, wordt de controle overgeslagen, en een fout blokkeert de deployment niet.

## Herstel na het opstarten

Een periodieke reconciler herstelt repository's die na het opstarten uitvallen. Zie [Autostart en herstel](/nl/docs/autostart-recovery).

## Gerelateerd

- [Diensten](/nl/docs/services)
- [Autostart en herstel](/nl/docs/autostart-recovery)
- [Repository's](/nl/docs/repositories)
