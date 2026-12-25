---
title: "Sebezhetőségek bejelentésének szabályzata"
description: "Hogyan jelenthet be biztonsági sebezhetőséget a Rediaccban: hatókör, jóhiszemű kutatás védelme, a bejelentés módja és a várható válaszidők."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: hu
sourceHash: "4ffe6edec047bdfd"
---

A Rediacc szívesen fogadja a termékeiben és szolgáltatásaiban talált biztonsági sebezhetőségek bejelentését. Ez a szabályzat leírja, mi tartozik a hatókörbe, hogyan kell bejelentést tenni, és mire számíthat a bejelentő. A géppel olvasható kapcsolattartási fájl itt található: `/.well-known/security.txt` (RFC 9116).

## Hatókör

A hatókörbe tartozik:

- Az `rdc` CLI és a kiszolgálón futó Rediacc-ügynök.
- A fiókkiszolgáló, annak webportálja és API-ja.
- A Rediacc webhelyei a `rediacc.com` és a `rediacc.cloud` alatt.
- A kiadási termékek: binárisok, konténerlemezképek és telepítők.

Nem tartozik a hatókörbe:

- Az olyan megállapítás, amelyhez fizikai hozzáférés kell egy géphez, vagy olyan végpont, amely már a bejelentő irányítása alatt áll.
- A túlterheléses szolgáltatásmegtagadás (DoS), a levélszemét és a munkatársak elleni megtévesztés (social engineering).
- Az automatikus vizsgálóeszközök kimutatott hatás nélküli jelentései.
- A Rediacc által változtatás nélkül továbbterjesztett, harmadik féltől származó szoftverek sebezhetőségei. Ezeket az eredeti projektnek kell küldeni, egy másolatot itt is szívesen fogadunk.

## A bejelentés módja

Küldje a bejelentést a [security@rediacc.com](mailto:security@rediacc.com) címre, lehetőleg angolul, az alábbiakkal:

1. Az érintett termék és verzió, vagy az URL.
2. A reprodukálás lépései vagy egy működő példa (proof of concept).
3. A várható hatás.
4. Az, hogy a probléma már nyilvános-e, vagy kihasználják-e.
5. Egy kapcsolattartási cím, és hogy kíván-e megemlítést.

Valódi ügyféladat ne kerüljön a bejelentésbe: elég a hozzáférés minimális bizonyítéka.

## Jóhiszemű kutatás védelme

A Rediacc nem indít és nem támogat jogi lépést olyan bejelentő ellen, aki jóhiszeműen jár el, vagyis:

- Csak saját fiókokat, gépeket és adatokat, illetve a Rediacc tulajdonában lévő eszközöket tesztel.
- Megáll a probléma bizonyításánál, és mások adatait nem olvassa, nem módosítja, nem másolja és nem törli.
- Nem rontja a szolgáltatást más felhasználók számára.
- Haladéktalanul bejelenti a problémát, és a közzététel dátumáig bizalmasan kezeli a részleteket.

Az e határokon belül végzett munkát engedélyezettnek tekintjük, és a Rediacc ezt meg is mondja annak a harmadik félnek, aki rákérdez.

## Válaszidők

| Lépés | Cél |
|---|---|
| Visszaigazolás | 2 munkanap |
| Első értékelés, a súlyossággal | 5 munkanap |
| Állapotjelentés a nyitott ügyről | Legalább 14 naponta |
| Javítás vagy enyhítés, kritikus probléma | Az értékeléstől számított 14 nap |
| Javítás vagy enyhítés, egyéb megerősített probléma | Az értékeléstől számított 90 nap |

Ha egy bejelentéshez több idő kell, a bejelentő magyarázatot és új dátumot kap.

## Összehangolt közzététel

A részletek a javítással együtt jelennek meg, rendszerint az első értékeléstől számított 90 napon belül. Ha a bejelentő korábbi vagy későbbi közzétételt szeretne, megad egy dátumot, és a két fél megegyezik. A már élesben kihasznált sebezhetőséget incidensként kezeljük ([Biztonsági incidensek kezelése](/hu/docs/security-incident-response)).

## Megemlítés

A megerősített bejelentést a kiadási megjegyzésekben vagy a biztonsági közleményben a bejelentő által választott névvel vagy álnévvel tüntetjük fel. A Rediacc nem működtet fizetett hibavadász-programot.

## Kapcsolódó oldalak

- [Biztonsági incidensek kezelése](/hu/docs/security-incident-response)
- [Fiókbiztonság és API](/hu/docs/account-security)
