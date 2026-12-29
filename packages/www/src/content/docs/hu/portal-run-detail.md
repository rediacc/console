---
title: A portálon indított futás részletei
description: Egyetlen futás oldala az állapottal, az indítójával, az időtartammal, a lépésekkel és a kimenettel, valamint a Futtatás újra és a Futtatás most gombbal.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: hu
sourceHash: "774576272a299b44"
---

# A portálon indított futás részletei

Minden tárolt futásnak van egy oldala a **/account/console/runs/:runId** címen, amely a [Futások](/hu/docs/portal-runs) egy sorának **A futás részletei** linkjéről érhető el. A címe „parancs, gép: gépnév” alakú, alatta kis betűkkel a futás azonosítója.

## Zárolt konfiguráció

A futás kimenete a szervezet konfigurációs kulcsával van titkosítva. Amíg a konfiguráció zárolva van, az oldalon csak egy lakat és az **Oldja fel a futás megtekintéséhez** felirat látható a feloldási kéréssel. A futásról semmi nem olvasódik be és nem jelenik meg a konfiguráció feloldásáig, mert már a parancs és az állapot is elárulná, mi futott.

## Adatok

Feloldás után az oldal a következőket sorolja fel:

- **Állapot**, szövegként és jelvényként.
- **Futtatta**, a bejelentkezett felhasználó vagy egy csapattárs.
- **Elindult**, a böngésző helyi idejében.
- **Időtartam**, vagy **Folyamatban**, amíg a futás tart.
- **Hibakód**, sikertelen futásnál.

Az adatok alatt a futás kártyája áll. A csevegés és a parancs oldala ugyanezzel a kártyával jeleníti meg a futást.

## Eredmény és kimenet

A kártyának két lapja van:

- A **Futtatás** lap a lépéseket mutatja (az időtartamukat is, ha jelentették), valamint az eredményt. A sikertelen futás megmondja, miért hiúsult meg, és mit hagyott maga után.
- A **Kimenet** lap a szöveget a kiírt formában mutatja, legfeljebb az utolsó 8 KB-ot. A **Másolás** gomb a vágólapra teszi, és ha a kimenet hosszabb volt, a felirata **Másolás (részleges)**.

Az asszisztens által futtatott parancs tárolt kimenete a **Kimenet megjelenítése** gomb egyetlen megnyomására nyílik meg, mivel az asszisztens elől elrejtett értékeket is tartalmazhat. A semmit ki nem író futásnál ez áll: **Nem rögzült kimenet.** Ha a jelenlegi kulcs nem nyitja meg a kimenetet, ez áll ott: **A kimenetet nem sikerült megnyitni.**

## Tovább futó feladat

A még folyamatban lévő leválasztott futás követi a feladatát a gépen, és a lépések érkezésük sorrendjében jelennek meg a kártyán. A befejezett futás soha nem kérdezi meg a végrehajtót, így az a gép, amely már nem ismeri a feladatot, nem változtathatja hibává a tárolt választ.

## Futtatás újra és Futtatás most

A **Futtatás újra** beírja a tárolt parancssort az asszisztens szövegmezőjébe, és semmit nem futtat, így az Enter lenyomásakor minden szokásos ellenőrzés érvényes. A titokmaszkolás által eltávolított kapcsolók üresen maradnak, és az **Adja meg újra** alatt szerepelnek, az ebben a verzióban már nem létező kapcsolók pedig kimaradnak, és a rendszer megnevezi őket. A gomb megvárja, amíg a futás válaszol, és ha a parancs már nem létezik, az ok megjelölésével le van tiltva.

A **Futtatás most** csak a futás indítójának jelenik meg, és csak olyan parancsnál, amely nem romboló, és nem volt benne kitakart argumentum. Egyetlen kattintás elküldi a tárolt argumentumokat, és megnyitja az új futás oldalát. Az asszisztens által indított futásnál helyette **A beszélgetés megnyitása** jelenik meg.

## Nem elérhető futások

A 30 nap után törölt, soha nem létezett vagy a megtekintő számára nem látható csapathoz tartozó futás egyetlen semleges oldalt kap: **Ez a futás nem érhető el. A futásokat 30 napig őrizzük meg.**, a **Vissza a futásokhoz** linkkel. A válasz minden esetben ugyanaz, így semmit nem árul el egy másik csapat futásairól. Ha a beolvasás más okból sikertelen, egy mondat és az **Újratöltés** gomb jelenik meg, amely csak újra beolvas.
