---
title: "Automaatkäivitus alglaadimisel"
description: "Haagi hoidlad ja käivita nende teenused automaatselt, kui masin käivitub."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: et
sourceHash: "9bc1fad33a3b86cb"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Automaatkäivitus alglaadimisel

Ilma automaatkäivituseta tuleb hoidlad pärast masina taaskäivitust käsitsi haakida ja käivitada. Kui automaatkäivitus on sisse lülitatud, haagib masin hoidla, käivitab selle Dockeri deemoni ja täidab käivitamisel funktsiooni `up()`. Seiskamisel täidab see funktsiooni `down()`, peatab deemonid ja sulgeb krüptitud andmekandjad.

Automaatkäivituse lubamine salvestab hoidla võtmefaili masina kettale. Igaüks, kellel on masinas juurõigused, saab siis hoidla ilma kettavõtmeta haakida. Kaalu seda enne ohumudeli taustal.

## Lubamine ja keelamine

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

Kettavõti töötab edasi ka siis, kui automaatkäivitus on sees. Keelamine eemaldab salvestatud võtme.

## Pärast masinate vahelist ülekannet

Pärast käske `repo push`, `repo pull` või migratsiooni ei ühti uue masina võtmefail enam. Kui automaatkäivitus on lubatud, tuvastab `rdc repo up` selle ja loob võtmefaili uuesti, kuvades teate `Refreshing keyfile credential for <guid>`. Kettavõtit ei muudeta kunagi. Kui automaatkäivitus on väljas, jäetakse kontroll vahele ja tõrge ei takista juurutamist.

## Taastumine pärast käivitamist

Perioodiline lepitaja taastab hoidlad, mis pärast käivitamist maha kukuvad. Vaata [Automaatkäivitus ja taastamine](/et/docs/autostart-recovery).

## Seotud

- [Teenused](/et/docs/services)
- [Automaatkäivitus ja taastamine](/et/docs/autostart-recovery)
- [Repositooriumid](/et/docs/repositories)
