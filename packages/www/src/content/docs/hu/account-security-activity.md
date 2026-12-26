---
title: Tevékenység, munkamenetek és beállítások
description: Tekintse át a bejelentkezési munkameneteket és a fiók eseményeit, és kezelje a profil, a jelszó és a kétlépcsős hitelesítés beállításait.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: hu
sourceHash: "26539a11dfb215b1"
---

# Tevékenység, munkamenetek és beállítások

A portál két oldala szolgál a személyes biztonságra: a Tevékenység megmutatja, ki mit és honnan végzett, a fiókbeállítások pedig a bejelentkezési adatokat tartalmazzák.

## Tevékenység és munkamenetek

A Tevékenység oldal a **/account/activity** címen minden bejelentkezett munkamenetet felsorol az IP-címmel és az eszközzel együtt.

- A **Visszavonás** egyetlen munkamenetet zár le.
- A **Többi munkamenet visszavonása** a jelenlegi kivételével mindet lezárja.

A munkamenetek alatt található az eseménytörténet, típus szerinti szűrővel, minden esemény forrásával és végrehajtójával, a teljes bejegyzéshez pedig a **Részletek** gombbal.

A történetnek két nézete van. A Személyes csak a tag saját eseményeit mutatja. A Szervezet a tulajdonosoknak és az adminisztrátoroknak minden tag eseményeit megmutatja, egy választó pedig a jelenlegi csapatra vagy az összes csapatra szűkíti.

Az `rdc` a gépeken futtatott parancsait is ebbe a történetbe írja. Egy ilyen esemény tartalmazza a gép és az alkalmazás nevét, a parancsot, annak eredményét, sikertelenség esetén pedig a hibaszöveget. Három hónapig őrizzük meg. [Saját üzemeltetésű fiókkiszolgálón](/hu/docs/on-premise) ugyanaddig marad meg, mint ott a többi esemény.

## Fiókbeállítások

A beállítások párbeszédablakának Fiók lapja a **/account/settings** címen a bejelentkezési adatokat tartalmazza. A biztonsági összefoglaló megmutatja az aktív munkamenetek számát és a legutóbbi biztonsági eseményt, a Tevékenység oldalra mutató linkkel.

- **Profil.** A cég neve és a fiók e-mail-címe. Az e-mail-cím módosítását levélben kell megerősíteni.
- **Megjelenített név.** A módosítást indoklással kell beküldeni, és akkor lép életbe, amikor egy adminisztrátor jóváhagyja. A függőben lévő vagy elutasított kérelemnél látható a hozzá tartozó megjegyzés.
- **Jelszó.** Módosítsa a jelenlegi jelszót, vagy állítson be egyet olyan fiókhoz, amelybe csak bejelentkező linkkel lehet belépni.
- **Kétlépcsős hitelesítés.** Kapcsoljon be egy hitelesítő alkalmazást, vagy kapcsolja ki egy ellenőrző kód megadásával.
- **Visszajelzési jelentések.** Válassza ki, hogy a szervezet adminisztrátorai megkapják-e a CLI hibajelentéseit, és hogy a konzol felajánlja-e hibajelentés küldését, ha egy Rediacc-probléma hibát okoz.

## Kapcsolódó oldalak

- [Fiókbiztonság és API](/hu/docs/account-security)
- [Fiókkezelés](/hu/docs/account-management)
