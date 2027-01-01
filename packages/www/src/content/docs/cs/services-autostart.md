---
title: "Automatické spouštění při startu"
description: "Automaticky připojte repozitáře a spusťte jejich služby při startu stroje."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.4
language: cs
sourceHash: "9bc1fad33a3b86cb"
---

# Automatické spouštění při startu

Bez automatického spouštění je po restartu stroje nutné repozitáře ručně připojit a spustit. Když je automatické spouštění zapnuté, stroj při startu připojí repozitář, spustí jeho démona Dockeru a provede `up()`. Při vypínání provede `down()`, zastaví démony a zavře šifrované svazky.

Zapnutí automatického spouštění uloží na disk stroje soubor s klíčem repozitáře. Kdokoli s přístupem root ke stroji pak může repozitář připojit bez klíče disku. Nejdřív zvažte, zda to odpovídá vašemu modelu hrozeb.

## Zapnutí a vypnutí

```bash
rdc repo admin autostart enable my-app    # asks for the disk key
rdc repo admin autostart enable           # every repository
rdc repo admin autostart disable my-app   # removes the key file
rdc repo admin autostart list -m server-1
```

Klíč disku funguje i při zapnutém automatickém spouštění. Vypnutím se uložený klíč odstraní.

## Po přenosu mezi stroji

Po `repo push`, `repo pull` nebo migraci už soubor s klíčem na novém stroji neodpovídá. Když je automatické spouštění zapnuté, `rdc repo up` to zjistí, soubor s klíčem znovu vygeneruje a vypíše `Refreshing keyfile credential for <guid>`. Klíč disku se nikdy nemění. Když je automatické spouštění vypnuté, kontrola se přeskočí a její selhání nasazení nezablokuje.

## Obnova po startu

Repozitáře, které po startu spadnou, obnovuje pravidelně spouštěný proces. Viz [Automatické spouštění a obnova](/cs/docs/autostart-recovery).

## Související

- [Služby](/cs/docs/services)
- [Automatické spouštění a obnova](/cs/docs/autostart-recovery)
- [Repozitáře](/cs/docs/repositories)
