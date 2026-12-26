---
title: A portálon indított futás részletei
description: Egyetlen futás oldala az állapottal, az indítójával, az időtartammal, a lépésekkel és a kimenettel, valamint a Futtatás újra és a Futtatás most gombbal.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: hu
sourceHash: "b631255504a41703"
---

# A portálon indított futás részletei

Minden tárolt futásnak van egy oldala a **/account/console/runs/:runId** címen, amely a [Futások](/hu/docs/portal-runs) egy sorának **A futás részletei** linkjéről érhető el. A címe „parancs, gép: gépnév” alakú, alatta kis betűkkel a futás azonosítója.

## Zárolt konfiguráció

A futás kimenete a szervezet konfigurációs kulcsával van titkosítva. Amíg a konfiguráció zárolva van, az oldalon csak egy lakat és az **Oldja fel a futás megtekintéséhez** felirat látható a feloldási kéréssel. A futásról semmi nem olvasódik be és nem jelenik meg a konfiguráció feloldásáig, mert már a parancs és az állapot is elárulná, mi futott.

## Adatok és lépések

Feloldás után egy kártya a következőket sorolja fel:

- **Állapot**, szövegként és jelvényként.
- **Futtatta**, a bejelentkezett felhasználó vagy egy csapattárs.
- **Elindult**, a böngésző helyi idejében.
- **Időtartam**, vagy **Folyamatban**, amíg a futás tart.
- **Hibakód**, sikertelen futásnál.

Ha a futás a lépések idejét is jelentette, megjelenik egy **Lépések** kártya az egyes lépések időtartamával.

## Kimenet

A **Kimenet** kártya a futás által kiírt szöveg utolsó 8 KB-ját mutatja. Ha a kimenet hosszabb volt, egy sor jelzi: **A kimenet utolsó 8 KB-ja látható**. A semmit ki nem író futásnál ez áll: **Nem rögzült kimenet.**, a jelenlegi kulccsal meg nem nyitható kimenetet pedig piros szöveg jelzi.

## Élő feladat

A még folyamatban lévő leválasztott futás egy **Élő feladat** szakaszt is kap, amely a gépen követi a feladatot a lépéseivel és naplójával. A befejezett futás soha nem kérdezi meg a végrehajtót, így az a gép, amely már nem ismeri a feladatot, nem változtathatja hibává a tárolt választ.

## Futtatás újra és Futtatás most

A **Futtatás újra** beírja a tárolt parancssort a terminálba, és semmit nem futtat, így az Enter lenyomásakor minden szokásos ellenőrzés érvényes. A titokmaszkolás által eltávolított kapcsolók üresen maradnak, és az **Adja meg újra** alatt szerepelnek, az ebben a verzióban már nem létező kapcsolók pedig kimaradnak, és a rendszer megnevezi őket. A gomb megvárja, amíg a futás válaszol, és ha a parancs már nem létezik, az ok megjelölésével le van tiltva.

A **Futtatás most** csak a futás indítójának jelenik meg, és csak olyan parancsnál, amely nem romboló, és nem volt benne kitakart argumentum. Egyetlen kattintás elküldi a tárolt argumentumokat, és megnyitja az új futás oldalát. Az asszisztens által indított futásnál helyette **A beszélgetés megnyitása** jelenik meg.

## Nem elérhető futások

A 30 nap után törölt, soha nem létezett vagy a megtekintő számára nem látható csapathoz tartozó futás egyetlen semleges oldalt kap: **Ez a futás nem érhető el. A futásokat 30 napig őrizzük meg.**, a Futások oldalra mutató linkkel. A válasz minden esetben ugyanaz, így semmit nem árul el egy másik csapat futásairól. Ha a beolvasás más okból sikertelen, egy mondat és az **Újratöltés** gomb jelenik meg, amely csak újra beolvas.
