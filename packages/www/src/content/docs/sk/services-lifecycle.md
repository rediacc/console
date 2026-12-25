---
title: "Životný cyklus súboru Rediaccfile"
description: "Kontroly stavu, triedy opráv, časové limity a poradie vypínania pre funkcie súboru Rediaccfile."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: sk
sourceHash: "34c86df1d8a0ed66"
---

# Životný cyklus súboru Rediaccfile

Okrem `up()` a `down()` môže Rediaccfile hlásiť stav repozitára a opraviť ho. Každá funkcia má časový limit a `down()` vždy dostane príležitosť skončiť skôr, než sa kontajnery zastavia. Základy opisujú [Služby](/sk/docs/services).

## Stav

`health()` hlási stav repozitára cez svoj návratový kód: `0` v poriadku, `1` varovanie, `2` chyba, `75` ešte nabieha (varovanie). Spúšťa sa pri `rdc repo health`, `rdc machine health` a v kontrole stavu pri nasadení.

- Spustí sa `health()` z každého súboru Rediaccfile a počíta sa najhoršia úroveň.
- Repozitár, v ktorom žiadny Rediaccfile nedefinuje `health()`, hlási, že kontrola chýba, nikdy nie že je v poriadku.
- Prekročenie časového limitu je pre `rdc repo health` a `rdc machine health` chyba. Kontrola stavu pri nasadení ho číta ako stav „ešte nabieha“ a skúša znova.

## Oprava

`repair()` sa spúšťa pri `rdc repo repair` a pri `rdc machine repair` pre repozitár, ktorého `health()` nie je v poriadku. Spustí sa iba vtedy, keď `health()` z jej vlastného súboru nie je v poriadku, a potom sa `health()` spustí znova. Ak `repair()` zlyhá alebo prekročí časový limit, je to chyba. Repozitár, ktorý ešte nabieha, treba nechať na pokoji.

`repair()` dostáva `REDIACC_HEALTH_LEVEL` (`warning` alebo `error`) a `REDIACC_HEALTH_OUTPUT` (koniec výstupu `health()`). Riadok s komentárom deklaruje, nakoľko je funkcia bezpečná:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Trieda | Kto ju spúšťa |
|---|---|
| `auto-safe` | `rdc machine repair` a `rdc repo repair` ju spúšťajú samy |
| `auto-with-backup` | Spustí sa iba s `--with-backup`, po úspešnej snímke |
| `operator-only` | Nikdy sama. `rdc repo repair` sa najprv spýta alebo prijme `--yes` a `rdc machine repair` ju nikdy nespustí |

`repair()` bez deklarácie je `operator-only`. `window=only` obmedzuje spustenie na okno údržby stroja (pozrite si [Monitorovanie](/sk/docs/monitoring#repair)), ak nie je zadané `--window-override`. Keď triedu deklaruje viac riadkov, počíta sa najprísnejšia.

## Časové limity

`up()` a `down()` majú každá 10 minút. Rediaccfile môže limit zvýšiť riadkom s komentárom:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Kľúč | Predvolené | Strop |
|---|---|---|
| `up` | 10 minút | 60 minút |
| `down` | 10 minút | 15 minút |
| `backup` | 30 sekúnd | 300 sekúnd |
| `health` | 30 sekúnd | 300 sekúnd |
| `repair` | 5 minút | 30 minút |

Direktíva limit iba zvyšuje, najviac po jeho strop, takže repozitár nemôže skrátiť `down()` natoľko, aby bola násilne ukončená. Neznáme kľúče sa ignorujú s upozornením. Pri prekročení limitu sa funkcia požiada, aby skončila, a o 10 sekúnd neskôr sa násilne ukončí.

## Poradie vypínania

Kontajnery repozitára sa nezastavia, kým neskončí jeho `down()`. Platí to pre `rdc repo down --unmount`, `machine converge`, reštart služby Docker repozitára aj vypnutie hostiteľa a `down()` sa spustí raz pri každom zastavení.

- Keď `down()` prekročí limit v postupe, ktorý ju potrebuje vopred, napríklad `repo down --unmount`, kontajnery bežia ďalej. `--force` pokračuje aj tak.
- Keď `down()` prekročí limit počas vypínania hostiteľa alebo reštartu služby, násilne sa ukončí a zastavovanie pokračuje.
- Pád démona Docker alebo hostiteľa či výpadok napájania `down()` preskočí.

## Súvisiace

- [Služby](/sk/docs/services)
- [Automatické spúšťanie a obnova](/sk/docs/autostart-recovery)
- [Monitorovanie](/sk/docs/monitoring)
