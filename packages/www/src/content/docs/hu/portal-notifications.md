---
title: "Portálértesítések és e-mail-értesítések"
description: Az Értesítések oldal a licenc-, mentési és fiókriasztásokhoz, valamint az Értesítési beállítások oldal, amely meghatározza, milyen e-maileket küld a portál.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: hu
sourceHash: "bb35d442e0f794b3"
---

# Portálértesítések és e-mail-értesítések

A portál két helyen jelzi az eseményeket. Az Értesítések a portálon belüli lista a licenc-, mentési és fiókriasztásokról. Az Értesítési beállítások oldal határozza meg, hogy ezek közül mely események érkezzenek meg e-mailben is.

## Értesítések

A **/account/notices** címen lévő Értesítések oldalon e-mailre várás nélkül látható, mi igényel figyelmet: egy frissítési határidejéhez közeledő licenc, egy sikertelen mentés, egy hamarosan lejáró tanúsítvány. Az értesítések 180 napig maradnak meg. A portál fejlécében lévő csengő az olvasatlanok számát mutatja, megnyitja a legfrissebb néhányat, az Összes megtekintése pedig a teljes oldalra visz.

Fő műveletek:

- Az **Olvasott** egy értesítés olvasatlan állapotát törli. A csengőnél lévő **Mind olvasott** az összesét.
- Az **Elvetés** eltávolít egy értesítést a listáról.
- A **Részletek megjelenítése** kibontja a több adattárat vagy licencet csoportosító értesítést. Az adattárnevek a konfigurációtár feloldása után jelennek meg, addig minden elemnél a GUID első 8 karaktere látható.
- Az **Idővonal megnyitása** egy forenzikai anomáliáról szóló értesítésen jelenik meg, és az érintett adattár idővonalára ugrik.
- A **Következő** a korábbi értesítésekhez lapoz.

A licencértesítés felsorolja az egyes licenceket a frissítési és végleges lejárati dátumukkal. Az `rdc plan status` mindegyikhez megmutatja a megújításához szükséges pontos parancsot. Azt a licencet, amelynek adattára már nem létezik, az `rdc plan retire <guid>` paranccsal vagy a Csomag oldalon az Elvetés gombbal távolíthatja el.

### Felugró ablakok

Az új értesítés felugró ablakként is megjelenik a portál jobb alsó sarkában, egyszerre a böngésző egyetlen lapján. A böngészőben tett első látogatás előtt már meglévő értesítések nem ugranak fel.

- A **Megjelölés olvasottként** törli az értesítést és a csengő számlálóját.
- A **Bezárás** elrejti a felugró ablakot, az értesítés pedig olvasatlan marad.
- A tájékoztató és figyelmeztető ablakok 10 másodperc után eltűnnek, rámutatáskor és fókuszban ez szünetel. A kritikus ablakok addig maradnak, amíg nem intézkedik.
- Egyszerre legfeljebb három jelenik meg, a `+N more` pedig megnyitja a csengőt.

Az Értesítési beállítások oldalon **A portálon** alatti **Új értesítések megjelenítése felugró ablakban** kapcsolóval kapcsolhatja ki a felugró ablakokat. A csengő nem változik.

## Értesítési beállítások

A **/account/notifications** címen lévő Értesítési beállítások oldalon választhatja ki, milyen e-maileket küldjön a portál. A beállítások tagonként érvényesek, és minden kapcsoló azonnal hat.

Az oldalon három csoport van:

- **Biztonság.** A jelszó, az e-mail-cím és a kétlépcsős hitelesítés módosításairól mindig küldünk értesítést, ezek Kötelező jelvényt viselnek. Az új eszközről való bejelentkezés, a CLI-eszköz jóváhagyása, az API-token létrehozása, a sikertelen bejelentkezések miatti zárolás és a visszavont munkamenetek kikapcsolhatók.
- **Szervezet és termék.** Elfogadott meghívók, szerepkör- és csapatváltozások, adattár-frissítési és lejárati emlékeztetők, licencmegújítási emlékeztetők, mentések állapota, tanúsítvány, tesztlicenc és delegációs tanúsítvány lejárata, valamint figyelmeztetések forenzikai anomáliákra. A portál csak akkor küld e-mailt egy eseményről, ha az a tag szerepköre szempontjából releváns.
- **Hírlevél.** A Feliratkozás és a Leiratkozás a termékfrissítéseket és a hírleveleket vezérli, a fenti fiók-e-mailektől függetlenül.
