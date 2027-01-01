---
title: Portálleltár
description: "Egy pillantással látható, egészséges-e minden kiszolgáló: gépenként egy állapotkártya, és a felhasznált mentési tárhely, gépek és AI-kreditek."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: hu
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Portálleltár

A Leltár a portál kezdőoldala a **/account/dashboard** címen. Egy pillantásra két kérdésre válaszol: mennyit használtak el a csomagból, és rendben működik-e minden gép.

## Felhasználási sáv

A kártyák feletti sáv három csempét tartalmaz, ebben a sorrendben:

- A **Mentési tárhely** a csomag kvótájából felhasznált üzemeltetett mentési területet mutatja. Ha a gépek sikertelen mentést jelentenek az elmúlt 24 órában, a csempe hozzáírja ezek számát és azt, hány gép válaszolt.
- A **Gépek** azt mutatja, hány gép számít bele a csomag által fedezett számból, és hány az új. Egy új gép 7 nap után kezd számítani.
- Az **AI-kreditek** a megmaradt krediteket mutatja, vagy a `Saját szolgáltatót használ` szöveget, ha a szervezet saját modellszolgáltatót futtat.

Minden csempe akkor töltődik ki, amikor a saját válasza megérkezik, így egy lassú válasz soha nem tartja fel a többit.

## Gépkártyák

A sáv alatt a feloldott konfiguráció minden gépe egy kártyát kap. Egy online gép kártyája a következőket mutatja:

- A **Datastore**, a **Memória** és a **Konténerek** mérőit.
- Az operációs rendszert, a vCPU-k számát és az üzemidőt.
- Az adattárakat állapot szerint csoportosítva: fut, csatolva vagy leállítva.
- A **Biztonsági mentések** részt: a mentett és ellenőrzött adattárak száma, az utolsó futás óta eltelt idő, és figyelmeztetés, ha egy futó adattárnak nincs mentése.
- Jelölőket a tanúsítványokhoz és a legközelebbi lejáratukhoz, az utolsó tárhely-ellenőrzéshez (scrub) és az érvényes licencekhez.

A nem válaszoló gép Offline kártyát kap, azzal a tanáccsal, hogy ellenőrizze, be van-e kapcsolva és elérhető-e. A kártya frissítés gombja csak azt az egy gépet olvassa be újra. A **Gép megtekintése** a gép saját oldalát nyitja meg.

A kártyákhoz fel kell oldani a konfigurációt. Amíg zárolva van, az oldal helyettük a zárolásról szóló értesítést mutatja. Ha a csomag nem tartalmazza a webkonzolt, az oldal a csomaghoz vezető linket mutat, ha pedig a feloldott konfigurációban nincs gép, ezt jelzi.

## Egy gép vagy adattár oldala

Mindkét oldal azzal kezdődik, hogy mi a helyzet. A számok magától a géptől származnak, néhány másodperccel az oldal megnyitása után.

Alatta a leggyakoribb teendők állnak, például másolat, mentés teszttel vagy egy pillantás a naplóba. Ez a gép vagy adattár már ki van töltve. Utána a gép oldala felsorolja az adattárait, az adattár oldala pedig a legutóbbi futásait mutatja. A parancsok teljes listája egy lejjebb lévő sorból nyílik.

A **Nevek alkalmazás nélkül** azokat az adattárakat sorolja fel, amelyeket a beállítások egy géphez megneveznek, de a gépen nincsenek meg. A **Név eltávolítása** előbb újra megnézi a gépet, és megerősítést kér, mielőtt bármit megváltoztatna.

## Több igénylése

A szervezet adminisztrátorai számára minden felhasználási csempén van egy **Több igénylése** gomb. Ez párbeszédablakot nyit, amelyben a kívánt mennyiség és egy nem kötelező megjegyzés adható meg. Az elküldés rögzíti a kérést, és a csempe a gomb helyén a függőben lévő mennyiséget mutatja. Fajtánként egyszerre csak egy kérés lehet nyitva.
