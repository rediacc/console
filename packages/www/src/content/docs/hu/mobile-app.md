---
title: Mobilalkalmazás
description: Riasztások a böngészőben és az áruházi alkalmazásban, a kiszolgáló beállítása, a telefonos feloldás és a Rediacc alkalmazás aláíratlan tesztbuildjei.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: hu
sourceHash: "3f0caea4971b12db"
---

# Mobilalkalmazás

A Rediacc alkalmazás egy vékony natív keret a webportál körül. Annak a kiszolgálónak a portálját nyitja meg, amelyen a fiók van, ezért minden képernyő megegyezik azon a kiszolgálón lévővel.

## Riasztások

A riasztások csak azonosítókat tartalmaznak, adattáradatot soha, és megnyitják a bennük megnevezett jóváhagyást, ügyet vagy automatizált csevegést.

- A **böngészős riasztások** minden telepítésen működnek. A portál a böngészőből alkalmazásként telepíthető, és a böngésző akkor is rendszerértesítést jelenít meg, ha a lap be van zárva. A beállítási kártyán kapcsolhatja be őket.
- Az **áruházi alkalmazás riasztásai** a Rediacc felhőből küldött natív értesítések. A vállalat által futtatott telepítések csak azután továbbítják őket, hogy az adminisztrátor bekapcsolta a továbbítást. A továbbítás egy telepítésazonosítót és egy önmagában semmit el nem áruló azonosítót visz át, tartalmat soha.

## A kiszolgáló kiválasztása

Az első képernyő megkérdezi, melyik Rediacc kiszolgálón van a fiók. A Rediacc felhő az eu, az us és az asia régiót kínálja. Az a vállalat, amely maga futtatja a Rediacc szoftvert, a saját címét adja meg, például `https://portal.example.com`. A címet mentés előtt az alkalmazás összeveti a kiszolgáló nyilvános adataival és API-verziójával. Több kiszolgáló is elmenthető, és az alkalmazás a kiválasztottat nyitja meg.

## Feloldás telefonnal

A konfiguráció feloldása a telefonon lévő passkey-jel történik. A kulcs a telefonon oldódik fel, és a kiszolgáló soha nem látja. Egyéni kiszolgálón az iOS a rendszer webes hitelesítési lapján, a kiszolgáló saját oldalain jelentkeztet be.

## Aláíratlan buildek

A tesztbuildek aláíratlanok, amíg nincsenek áruházi fiókok: egy Android hibakeresési APK, egy Android bundle és egy iOS szimulátorbuild. A [letöltések oldala](/hu/downloads) felsorolja őket SHA-256 ellenőrző összeggel, és telepítés előtt a buildet össze kell vetni az ellenőrző összegével. Az Android-buildek emulátoron futnak teszt hitelesítőadat-szolgáltatóval, így a feloldási folyamat fizikai telefon nélkül is tesztelhető.
