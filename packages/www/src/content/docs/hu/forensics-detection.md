---
title: "Forenzika: észlelés"
description: "Hogyan jelöli meg a forenzika a szokatlan forgalmat, hogyan kapcsol egy adattárat teljes rögzítésre, és hogyan riasztja a tulajdonosokat és az adminisztrátorokat."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: hu
sourceHash: "1863590d94209bbb"
---

# Forenzika: észlelés

A rögzítés önmagában csak azután mutatja meg, mi történt, hogy valaki megnézi. Az észlelés a beérkezéskor vizsgálja a rekordokat, így az az adattár, amely adatokat kezd kijuttatni, még közben jelzést kap. Minden adattárat a saját előzményeihez hasonlít, soha nem egy mindegyikre azonos küszöbértékhez. A Rediacc által üzemeltetett fiókokban az észlelés tervben van, de még nem elérhető.

## A kiugrásjelző

Minden rögzítési szinten egy jelző figyeli a percenkénti kimenő bájtokat. Ha egy perc forgalma meghaladja az adattár saját mozgóátlagának tízszeresét, és több mint 50 MiB, az adattár 24 órára `full` rögzítésre vált. A jelzőnek előbb 24 órányi megfigyelésre van szüksége. A riasztást kiváltó perc nem számít bele az átlagba, így egyetlen adatkiszivárogtatás nem emelheti meg azt az alapszintet, amelynek a következőt el kell kapnia.

A jelző a gépen fut, ezért azonnal reagál, kapcsolat nélkül is.

## Kiszolgálóoldali detektorok

A fiókkiszolgáló saját detektorokat futtat a beérkező rekordokon, így az észlelés akkor is működik, ha a gépet feltörték. Az egyes rekordokat nyelvi modell nem olvassa.

| Detektor | Mit keres |
|---|---|
| A hét órái szerinti alapszintek | Az adattár adott órára jellemző ritmusán kívül eső bájtmennyiség, kapcsolatok, célok, DNS-nevek és folyamatok |
| Újszerű forgalmi folyam | A korábban látottaktól eltérő folyam |
| Kiugró kötegek | Kiugró pontszámú folyamköteg, a pontszámot meghatározó jellemzőkkel |
| Első észlelés | Olyan folyamat, amely korábban még meg nem nyitott érzékeny fájlt nyit meg |

Minden megállapítás felsorolja az okokat, amelyek kiváltották, és a magyarázata ezekből az okokból épül fel.

## Riasztások

Egy megállapításból portálértesítés és e-mail lesz a tulajdonosoknak, az adminisztrátoroknak és a biztonsági kapcsolattartónak. A kapcsolat nélküli gépen született megállapítás a gép adott adattárát `full` rögzítésre kapcsolja, és a kapcsolat helyreállásakor kézbesül, az eredeti észlelési idővel.

## Detektorfrissítések

A detektorparaméterek aláírt csomagokban érkeznek, és az aláíratlan vagy régebbi csomagot a rendszer elutasítja. A hálózattól elválasztott (air-gapped) telepítések ugyanezt az aláírt csomagot az `rdc server bundle` paranccsal kapják meg, hacsak nem adják meg a `--no-models` kapcsolót.

## Következő lépések

1. Nyisson vizsgálatot az adattáron, hogy az idővonalon lássa a megjelölt folyamokat.
2. Rögzítsen incidenst a bizonyítékok befagyasztásához ([Incidenskezelés](/hu/docs/incident-response)).

## Kapcsolódó oldalak

- [Forenzika](/hu/docs/forensics)
- [Incidenskezelés](/hu/docs/incident-response)
