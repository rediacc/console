---
title: Feladatok, jegyek és lekérdezés
description: Hogyan futnak feladatként a gépet érintő parancsok, hogyan csatlakoznak vissza a kliensek, és mi történik a követő lépésekkel
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: hu
sourceHash: "5d54f2b562339fb8"
---

# Feladatok, jegyek és lekérdezés

Minden, a gépet érintő parancs feladatként fut a gépen. A megszakadt kapcsolat soha nem állítja le a munkát, és bármely kliens újra átveheti a feladatot az azonosítója alapján. A végrehajtási modellt lásd: [Proxy és végrehajtó](/hu/docs/proxy-and-executor).

## Csatlakozási időablak

A végrehajtó legfeljebb 20 másodpercig közvetíti a feladat eseményeit, csendes időszakban 10 másodpercenként életjellel.

- Az időablakon belül befejeződő feladat ugyanabban a kérésben adja vissza az eredményét.
- A hosszabb feladat a `state: running` állapotot adja vissza a feladat azonosítójával, egy olyan sor után, amely megnevezi a gépet és az esetleges átfedő feladatokat.

A kliens ezután lekérdezi az utoljára látott sor utáni eseményeket, az üres válaszok között egyre ritkábban, és meg is szakíthatja a feladatot. Mindkét hívás ugyanazt az irányelvet alkalmazza, mint a feladatot indító parancs.

## Feladatok kezelése a CLI-ből

Minden hívás jegyet ír a CLI konfigurációs könyvtárába.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

A `job wait` a feladat kilépési kódjával lép ki. Ha a feladat sikerült, de valamelyik követő lépés sikertelen volt vagy még függőben van, a kilépési kód 1. A követés közben megnyomott Ctrl-C csak leválasztja a klienst, a feladatot nem szakítja meg.

## Követő lépések

A feladatot követő munka, például az eredmény rögzítése a konfigurációban vagy egy lista kiírása, a jegyen és a gépen rögzített **lépés**. A lépés egyszer fut le, ott, ahol először észlelik a feladat befejezését: magában a parancsban, az `rdc job wait` futtatásakor, a következő parancs által kiírt értesítésnél vagy a végrehajtó lekérdezésekor.

- A sikeres ághoz tartozó lépés csak akkor fut, ha a feladat sikerült. A hibaághoz tartozó lépés, például a visszagörgetés, csak akkor, ha a feladat sikertelen volt vagy megszakították.
- A csatlakozási időablakon belül befejeződő feladat a lépéseit akkor is elvégzi, ha a kliens lecsatlakozott.
- A lépések csak annál a konfigurációnál futnak, amelyik a feladatot indította. Minden más konfiguráció a `N steps pending for config <name>` üzenetet mutatja.
- A következő parancs értesítése legfeljebb 20 másodpercig futtatja a függő lépéseket, csak interaktív szöveges futásoknál. `-o json`, `-q` vagy MCP esetén semmit nem futtat, és a `steps pending: rdc job wait <id>` üzenetet írja a stderr kimenetre.
- A saját parancsa befejeződése után futó lépés nem csinál semmit, ha az, amire szánták, azóta megváltozott. Mielőtt bármit véglegesen törölne, megkérdez egy embert egy terminálnál; ha nincs ember, aki válaszolhatna, nem törli, és megnevezi a futtatandó parancsot.
- Amíg a lépések várakoznak, a szolgáltatás tovább fut, de késnek a DNS-nevek, a tanúsítványok szinkronizálása, a `repo up` utáni URL-lista, a fork, migráció vagy visszaállítás mentési ütemtervei és a következő push alaprekordja. Az `rdc job list` `steps pending` állapotot mutat.

## Átfedő feladatok

Ha egy indítás átfed egy ugyanazon az adattáron vagy gépen futó feladattal, figyelmeztetés jelenik meg azzal a paranccsal, amellyel csatlakozhat hozzá. Ha az átfedési irányelv elutasítja az indítást, a parancs 15-ös (`BUSY`) kóddal lép ki, és az elutasítás felsorolja az átfedő feladatokat.

## Parancsok, amelyek nem feladatok

Az interaktív parancsok (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), a kliensoldali átvitelek (`repo sync upload`, `download` és `status`, `backup upload` és `download`), a `job` parancsok, a `serve`, a `cluster kubeconfig` és a `machine access push` nem futnak feladatként. A `machine provision` és a `deprovision` helyi OpenTofu-szakaszai a kliensen futnak. Minden más, a gépet érintő parancs feladat.

## Megőrzés

| Feladat | Megőrzés ideje |
|---|---|
| Befejezett, csak olvasó feladat | 1 óra |
| Bármely más befejezett feladat | 7 nap |
| Át nem vett lépést tartalmazó feladat | 7 nap |
| Futó feladat | Soha nem törlődik |

A sor legfeljebb 2000 befejezett feladatot és 256 MiB adatot tart meg, a legrégebbit törli először, és kihagyja az át nem vett lépést tartalmazó feladatokat. A takarítás feladat indításakor fut, óránként legfeljebb egyszer.

## Kapcsolódó oldalak

- [Proxy és végrehajtó](/hu/docs/proxy-and-executor)
- [Webkonzol](/hu/docs/web-console)
- [Végrehajtói hozzáférés és gépbelépők](/hu/docs/proxy-and-executor-access)
