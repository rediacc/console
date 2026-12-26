---
title: "Automatické spúšťanie pri štarte"
description: "Pripojte repozitáre a spustite ich služby automaticky pri štarte stroja."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: sk
sourceHash: "9bc1fad33a3b86cb"
---

# Automatické spúšťanie pri štarte

Bez automatického spúšťania treba repozitáre po reštarte stroja pripojiť a spustiť ručne. Ak je zapnuté, stroj pri štarte pripojí repozitár, spustí jeho démona Docker a vykoná `up()`. Pri vypnutí vykoná `down()`, zastaví démonov a zatvorí šifrované zväzky.

Zapnutie automatického spúšťania uloží na disk stroja súbor s kľúčom k repozitáru. Ktokoľvek s prístupom root k stroju potom môže repozitár pripojiť bez kľúča disku. Najprv to zvážte vzhľadom na svoj model hrozieb.

## Zapnutie a vypnutie

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

Kým je automatické spúšťanie zapnuté, kľúč disku stále funguje. Vypnutie odstráni uložený kľúč.

## Po prenose medzi strojmi

Po `repo push`, `repo pull` alebo migrácii súbor s kľúčom na novom stroji už nesedí. Ak je automatické spúšťanie zapnuté, `rdc repo up` to zistí, súbor s kľúčom vytvorí znova a vypíše `Refreshing keyfile credential for <guid>`. Kľúč disku sa nikdy nemení. Ak je automatické spúšťanie vypnuté, kontrola sa preskočí a zlyhanie nasadenie nezablokuje.

## Obnova po štarte

Pravidelná kontrola obnovuje repozitáre, ktoré prestanú bežať po štarte. Pozrite si [Automatické spúšťanie a obnovu](/sk/docs/autostart-recovery).

## Súvisiace

- [Služby](/sk/docs/services)
- [Automatické spúšťanie a obnova](/sk/docs/autostart-recovery)
- [Repozitáre](/sk/docs/repositories)
