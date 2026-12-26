---
title: "Delegációs tanúsítványok"
description: "Az érvényességi szabályok, az egyetlen aktív tanúsítvány korlátja és a portál folyamata a helyszíni telepítések delegációs tanúsítványaihoz."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: hu
sourceHash: "a3d1a527c6db0f6e"
---

# Delegációs tanúsítványok

A delegációs tanúsítvány arra jogosítja fel a helyszíni telepítést, hogy az előfizetés korlátain belül a saját kulcsával írjon alá licenceket. Azoknak a szervezeteknek, amelyek gépei elérik a Rediacc fiókkiszolgálóját, nincs rá szükségük. A portál **/account/delegation-certs** oldalát minden ügyfél látja, a csomagok között csak az érvényességi korlátokban van különbség.

## Mit tartalmaz a tanúsítvány

A tanúsítvány megnevezi az előfizetést, és beépíti a csomag korlátait: gépek, adattárméret és havi licenckiadások száma. Emellett rögzíti az összes licenckiadás felső korlátját, a helyszíni kiszolgáló nyilvános kulcsát, a lánc kezdőpontját és az érvényességi időablakot. A Rediacc írja alá, ezért nem szerkeszthető.

## Érvényesség

| Csomag | Alapértelmezett érvényesség | Felső határ |
|---|---|---|
| Free | 15 nap | 30 nap |
| Professional | 60 nap | 120 nap |
| Business | 90 nap | 180 nap |
| Enterprise | 120 nap | 365 nap |

Az alapérték akkor érvényes, ha a kérésben nincs időtartam, a felső határ pedig a kérhető leghosszabb időtartam. A támogatás beállíthat egyedi értéket egy előfizetéshez, amely az alapértéket és a felső határt is felváltja, 1 és 365 nap között. Minden tanúsítvány legfeljebb az előfizetés végdátumáig és további 3 nap türelmi időig érvényes, ezért a havi előfizetések a számlázási ciklushoz igazított tanúsítványokat kapnak.

A létrehozási párbeszédablak előre megmutatja a tényleges időtartamot, és megadja, miért lett rövidebb: a csomag felső határa, az előfizetés egyedi beállítása vagy az előfizetés vége miatt.

Az automatikusan megújuló telepítések akkor újítanak meg, amikor az érvényesség körülbelül egyharmada van hátra, de soha nem korábban, mint a lejárat előtt a beállított számú nappal (alapértelmezés szerint 14).

## Egyetlen aktív tanúsítvány

Egy előfizetésnek legfeljebb egy aktív tanúsítványa lehet. Minden telepítés a saját helyi nyilvántartása alapján érvényesíti a kvótáit, ezért több tanúsítvány megsokszorozná a kvótát, és ezt sehogy sem lehetne egyeztetni. Az olyan környezeteknek, mint az éles, a teszt- és a katasztrófa utáni helyreállítási környezet, külön-külön előfizetés kell.

Második tanúsítvány létrehozásakor egy párbeszédablak két lehetőséget kínál:

- **Megújítás (ajánlott).** Meghosszabbítja a meglévő láncot. A már kiadott licencek továbbra is működnek.
- **Visszavonás és új létrehozása.** Új láncot indít. A régi tanúsítvánnyal kiadott licencek a régi tanúsítvány érvényességének lejárta után már nem ellenőrizhetők sikeresen. Csak akkor használja, ha más kulccsal rendelkező új telepítésre állt át, vagy ha a kulcs illetéktelen kézbe került.

A létrehozás előfizetésenként bármely 24 órás időszakban 10 kísérletre korlátozott, a sikerteleneket is beleértve. A portál megmutatja, mikor próbálkozhat újra.

## Ki mit tehet

| Művelet | Tulajdonos | Adminisztrátor | Tag |
|---|---|---|---|
| Listázás, megtekintés, letöltés | Igen | Igen | Igen |
| Létrehozás, visszavonás, automatikus megújítási token kiadása, hálózattól elszigetelt megújítás feldolgozása | Igen | Igen | Nem |

## Az automatikus megújítás bekapcsolása

Az `rdc server install` bekapcsolja, ha a bejelentkezett fiók adja ki a tanúsítványt. Létrehoz egy tokent, és az `UPSTREAM_URL` és az `UPSTREAM_API_KEY` értékét beírja a kiszolgáló beállításaiba. A portálon nincs gomb ehhez a tokenhez.

A token soha nem jár le, és nem ad hozzáférést a fiókhoz: a tanúsítvány megújítására jó, és ha a leküldéses üzenetek továbbítása be van kapcsolva, azok elküldésére is. A környezeti beállításokat a [Helyszíni telepítés](/hu/docs/on-premise) oldal írja le.

## Kapcsolódó oldalak

- [Licenclánc és delegáció](/hu/docs/license-chain)
- [Megújítás és audit elszigetelt hálózatban](/hu/docs/license-chain-air-gapped)
- [Helyszíni telepítés](/hu/docs/on-premise)
