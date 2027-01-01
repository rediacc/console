---
title: "PCI DSS-megfelelőség"
description: "A PCI DSS mely követelményeihez kapcsolódik a Rediacc titkosítása, adattárankénti elkülönítése és auditnaplója."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: hu
sourceHash: "9b62d022863d0938"
---

A PCI DSS v4.0.1 minden olyan szervezetre vonatkozik, amely kártyabirtokosi adatokat tárol, dolgoz fel vagy továbbít. Referencia: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

A Rediacc infrastruktúraeszköz, és nem PCI-tanúsított szolgáltatás. Adattár-elkülönítése és titkosítása szűkítheti a kártyabirtokosi adatokat tároló rendszerek körét. A hatókör meghatározása, a bizonyítékok és az értékelés továbbra is a szervezet feladata az értékelőjével együtt.

## A követelmények megfeleltetése

| Követelmény | A Rediacc képessége |
|-------------|--------------------|
| Req 1, hálózatbiztonsági védelmi intézkedések | Minden adattár saját Docker-démonban és hálózaton fut, a különböző adattárak konténerei nem kommunikálnak egymással. |
| Req 2, biztonságos konfigurációk | A Rediaccfile életciklus-hookjai reprodukálhatóvá teszik a konfigurációt. A titkosítási hitelesítő adatok véletlenszerűek. |
| Req 3, a tárolt kártyaszámlaadatok védelme | Minden adattár nyugalmi állapotban titkosítva van, a saját kulcsával. |
| Req 4, az adatok védelme átvitel közben | A távoli műveletek SSH-n futnak, a mentések titkosított köteteket visznek át. |
| Req 6, biztonságos fejlesztés | A fork olyan tesztkörnyezetet ad, amely nem kapcsolódik az éles rendszerhez. A fork azonban továbbra is éles adatokat tartalmaz, ezért tisztítsa meg az adatokat, vagy tekintse a hatókör részének. |
| Req 7, a hozzáférés korlátozása | Az egyik adattárhoz való hozzáférés nem ad hozzáférést egy másikhoz. SSH-kulcsos hitelesítés. |
| Req 8, azonosítás és hitelesítés | SSH-kulcsok, hatókörrel korlátozott, IP-címhez köthető API-tokenek, választható kétlépcsős hitelesítés. |
| Req 9, fizikai hozzáférés | A gépek az ügyfél ellenőrzése alatt állnak. A titkosított kötetek a hitelesítő adatok nélkül olvashatatlanok. |
| Req 10, naplózás és felügyelet | Az auditnapló rögzíti a hitelesítési, az API-token-, a konfigurációtár-, a licencelési és a gépműveleteket. Felhasználó, csapat, típus és dátum szerint szűrhető, és JSON-ba exportálható. |
| Req 12.8, külső szolgáltatók | A Rediacc nem dolgozza fel az adattárak adatait, kivéve az üzemeltetett biztonsági mentéseket, amelyeket titkosítva tárol, valamint azt, amit [az üzemeltetett parancsszolgáltatás](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) és az AI-csevegés beolvas, amikor a szervezet használja őket. |

## Hálózati szegmentálás

Az elkülönítés minden adattárnál alapértelmezett, nem pedig egy karbantartandó tűzfalszabály-készlet. A fizetéseket feldolgozó adattárnak saját Docker-démona és hálózata van, elkülönítve az ugyanazon a gépen lévő többi alkalmazástól.

Hogy ez a szegmentálás egy adott kártyabirtokosi adatkörnyezetben teljesíti-e a Req 1 követelményt, azt az értékelő dönti el. A gazdagépszintű védelmi intézkedések, a gép saját tűzfala és a géphez való hozzáférés az adattár határán kívül esnek.

## Hatókör

A saját üzemeltetés az alábbi módokon szűkítheti a hatókört:

- A kártyabirtokosi adatok Rediaccon átmenő útjában nincs felhőszolgáltató.
- A titkosítási hitelesítő adatokat az ügyfél konfigurációja őrzi.
- A fizikai biztonságot az ügyfél kezeli.

A Rediacc fiókszolgáltatása a fiók- és licencadatokat kezeli, nem az adattárak tartalmát. Kártyabirtokosi adat ne kerüljön konfigurációtár-bejegyzésekbe, adattárnevekbe és címkékbe.

## Kapcsolódó oldalak

- [Mit követel meg valójában a megfelelőség](/hu/docs/legal-overview)
- [Architektúra](/hu/docs/architecture)
- [Fiókbiztonság](/hu/docs/account-security)
