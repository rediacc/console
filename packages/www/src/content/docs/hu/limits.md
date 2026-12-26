---
title: Korlátok és kvóták
description: >-
  A Rediacc adattáraira, szolgáltatásaira, hálózatkezelésére és tárhelyére
  érvényes korlátok, felső határok és kvóták referenciája.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: hu
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Korlátok és kvóták

Ez az oldal összegyűjti a telepítést meghatározó korlátokat. Három korlát rögzített, ezek a hardverrel sem változnak: adattáranként 61 szolgáltatás, legalább Linux 6.1 kernel, valamint a Let's Encrypt domainenkénti tanúsítványkorlátja. Minden más rugalmas, és a géppel együtt nő. A csomagtól függő értékek (adattárméret, felhasználók, adattárak, üzemeltetett mentési tárhely) az [árak oldalon](/hu/pricing) találhatók.

## Szolgáltatások adattáranként

Egy adattár egyszerre legfeljebb **61 szolgáltatást** futtat. Minden szolgáltatás saját privát IP-címet kap, és egy adattár címblokkjában 61 hely van. A korlát elérése általában architekturális problémát jelez: helyezze át a kísérő (sidecar) konténereket és a megfigyelőügynököket külön adattárba, vagy csökkentse a független folyamatok számát.

## Adattárak és forkok

Az egy gépen lévő adattárak számának nincs rögzített korlátja. A lemez, a RAM és a CPU dönt:

| Erőforrás | Hatás |
|---|---|
| Lemez | Minden adattár titkosítva, a datastore pooljában tárolódik, és az összes adattárnak bele kell férnie |
| RAM | Minden futó adattár saját Docker-démont és konténereket indít |
| CPU | A párhuzamos indítás, mentés és fork átmeneti terhelést okoz |

A 32 GB RAM-mal és 500 GB tárhellyel rendelkező gépek jellemzően 100 vagy több adattárat futtatnak. A forkoknak sincs korlátja. A fork a változatlan adatokon osztozik a forrásával, saját címei és Docker-démonja van, és csak a létrehozás után írt adatokhoz használ lemezterületet.

## A datastore és az adattárak mérete

A datastore egy rögzített méretű pool, amely a gép beállításakor jön létre. Magától soha nem nő.

- Az ajánlott minimum 50 GB, a maximum a lemez mérete.
- [A pool bővítése](/hu/docs/setup-datastore#grow-a-datastore) kézzel történik. A gép beállításakor létrehozott pool használat közben bővíthető, a további helyi pool leállított állapotban.
- A poolhoz **Linux kernel 6.1 vagy újabb** szükséges.

Minden adattárnak van egy létrehozáskor beállított maximális mérete, alapértelmezés szerint 10 GB. Kézzel az `rdc repo resize` paranccsal módosíthatja, vagy beállíthat [automatikus méretirányelvet](/hu/docs/repositories-storage#automatic-size-policy), hogy a gép menet közben növelje egy megadott felső határig. Csak az adattárak nőnek automatikusan, a pool soha. Az adattár csak annyi helyet foglal, amennyit ténylegesen beleírtak, a [`repo trim`](/hu/docs/repositories-storage#reclaim-space-with-trim) pedig visszaadja a felszabadult helyet a poolnak. A kvóták összege meghaladhatja a pool méretét, ezért figyelje a [tárhely állapotjelentését](/hu/docs/monitoring#storage-health).

## CLI

| Korlát | Érték |
|---|---|
| Egyidejű `rdc` parancsok gépenként | Korlátlan; mindegyik saját SSH-kapcsolatot nyit |
| Párhuzamos adattárindítások (`repo up --all`) | Alapértelmezés szerint 3, a `--concurrency` kapcsolóval állítható |
| Az `rdc` munkamenet hossza | Nincs időkorlát |

## Kapcsolódó oldalak

- [Portok, útvonalak és tanúsítványok](/hu/docs/limits-networking)
- [A biztonsági mentés korlátai és kvótája](/hu/docs/limits-backups)
- [Támogatott rendszerek és ellenőrzőpont-korlátok](/hu/docs/limits-platform)
- [Követelmények](/hu/docs/requirements)
