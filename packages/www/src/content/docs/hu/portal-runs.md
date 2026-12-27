---
title: Futások a portálon
description: "Az utolsó 30 nap előzményei: minden, a gépeken lefutott parancs, szűrőkkel, eredménnyel, lépésekkel és a részletekre mutató linkkel."
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: hu
sourceHash: "e978741e17387303"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Futások a portálon

A Futások oldal a parancsok előzménye a **/account/console/runs** címen. A szervezet végrehajtója által futtatott minden parancs egy sort hagy maga után, ezért az oldalhoz nem kell gépet megadni. A sikertelen és az azonnal befejeződött futás ugyanúgy szerepel a listában, mint bármelyik másik.

## Szűrőgombok

Négy gomb szűkíti a listát. Egyszerre pontosan egy aktív, és a váltás a listát újra a legfrissebb futástól kezdi:

- A **Saját** a bejelentkezett felhasználó által indított futásokat listázza. Megnyitáskor ez van kiválasztva.
- A **Csapat** a felhasználó csapatának futásait listázza.
- A **Futó** a még folyamatban lévő futásokat listázza.
- A **Sikertelen** a hibával véget ért futásokat listázza.

A táblázat feletti szövegmező a betöltött sorokat parancs, gép vagy adattár szerint szűri.

## A futások listája

A sorok a legfrissebbtől kezdve jelennek meg, oldalanként 25, 50 vagy 100, és az **Előző**, illetve a **Következő** gombbal lapozhat. Az oldal nem mutat összesített darabszámot, mert a szervezet összes futásának megszámolása többe kerülne, mint amennyit a lista ér. A rendszer néhány másodpercenként újra beolvassa az aktuális oldalt, így a futó sor újratöltés nélkül követi a végrehajtót.

Minden sor ezeket mutatja:

- **Parancs**: a parancs útvonala, például egy `repo up` futás.
- **Gép**: az a gép, amelyen futott; üres, ha a futáshoz nem adtak meg gépet.
- **Állapot**: jelvény, amely lehet Fut, Leválasztva, Sikeres, Figyelmeztetések, Sikertelen, Megszakítva vagy Elveszett. Az Elveszett azt jelenti, hogy a végrehajtó nem jelenti tovább a futást, ezért az eredménye ismeretlen.
- **Elindult**: relatív időként.
- **Lépések**: halmozott sáv az időzített lépéseket jelentő futásoknál. Megnyitva a lépéseket a leglassabbtól kezdve sorolja fel.
- **A futás részletei**: link a [futás saját oldalára](/hu/docs/portal-run-detail).

Ha a gombnak és a szövegnek egyetlen futás sem felel meg, a táblázat sorok helyett ezt jelzi. A futásokat a rendszer 30 napig őrzi meg, majd törli, ezért a régebbi előzmények nem szerepelnek.
