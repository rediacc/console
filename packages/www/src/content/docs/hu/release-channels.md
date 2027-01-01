---
title: "Kiadási csatornák"
description: "Miben tér el az Edge és a Stable, és melyik csatornát érdemes futtatni."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: hu
sourceHash: "ae269d80d87b7991"
---

A Rediacc a CLI frissítéseit két csatornán adja ki: **Stable** és **Edge**. Mindkettő ugyanahhoz a termékhez csatlakozik, így a fiók, a csomag és a korlátok mindkettőn azonosak. A csatornák csak abban különböznek, hogy egy kiadás milyen hamar jut el a telepítéshez.

## A csatornák összehasonlítása

| | Stable | Edge |
|---|---|---|
| **Kiadási ütem** | 7 nap próbaidő után az Edge csatornán | Minden main ágba történő beolvasztás |
| **Mire a legjobb** | Éles és fizetős munkaterhelések | Korai hozzáférés és kiértékelés |
| **Kompromisszum** | A legújabb funkciók legfeljebb 7 nappal később érkeznek | Újabb, kevésbé tesztelt kód |
| **Csomagok, korlátok, fiók és adatok** | Azonos | Azonos |

Az alapértelmezés az Edge: a telepítőszkriptek és az `rdc update` ezt használja, hacsak nem választ csatornát, vagy nincs már eltárolva a konfigurációban. Az éles és fizetős munkaterhelések a Stable csatornát választják. A kritikus gyorsjavítások a próbaidő kivárása nélkül is kiadhatók a Stable csatornára.

## Hogyan működik az előléptetés

1. Minden main ágba történő beolvasztás azonnal megjelenik az Edge csatornán.
2. 7 napnyi Edge után a kiadás átkerül a Stable csatornára.
3. A kritikus gyorsjavítás egyszerre mindkét csatornára kikerülhet.

A Stable tehát legfeljebb 7 nappal marad le az Edge mögött, és a próbaidő kiszűri a regressziókat, mielőtt elérnék.

## Egy termék, két csatorna

A fiók a saját adatrégiójában él (`eu.rediacc.cloud`, `us.rediacc.cloud` vagy `asia.rediacc.cloud`), bármelyik csatorna fut. A csatornaváltás soha nem érinti a fiókot, annak adatait vagy előfizetését. Lásd [Adatrégiók](/hu/docs/data-regions).

## Csatornaváltás

A CLI a telepítéskor választott csatornát használja. A telepítőparancsok, a csomagkezelő beállítása és a csatornánkénti Docker-címkék a [Telepítés](/hu/docs/installation) oldalon találhatók. Már telepített CLI átállítása másik csatornára:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Verziószabályok

Egy telepítés root adminisztrátora a **/account/admin/version-policy** címen állítja be a szolgáltatás által még elfogadott legrégebbi kliensverziókat, így egy kiadás kivezethető anélkül, hogy meg kellene várni, amíg minden telepítés frissül. Minden klienstípusnak (CLI, asztali és webes) saját sora van.

1. Az **Add policy for:** melletti, a klienstípus nevét tartalmazó **Add** új sort nyit annak a klienstípusnak, amelynek még nincs.
2. Az **Edit** beállítja a **Min Version** értéket, amely alatt a szolgáltatás elutasítja a klienst, és a **Warn Version** értéket, amely alatt a kliens frissítési felszólítást kap.
3. A **Save**, új sorban az **Add** rögzíti a módosítást az időponttal és a módosítást végző adminisztrátorral.

## Kapcsolódó oldalak

- [Telepítés](/hu/docs/installation)
- [Adatrégiók](/hu/docs/data-regions)
