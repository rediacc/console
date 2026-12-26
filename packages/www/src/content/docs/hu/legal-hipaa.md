---
title: "HIPAA-megfelelőség"
description: "Hogyan felel meg a Rediacc titkosítási és elkülönítési architektúrája az egészségügyi adatok védelmére vonatkozó HIPAA-biztosítékoknak."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: hu
sourceHash: "25d5c42c279aecac"
---

A Health Insurance Portability and Accountability Act (HIPAA) az Egyesült Államokban ír elő követelményeket azoknak a védett egészségügyi adatoknak (PHI) a védelmére, amelyeket az érintett szervezetek (covered entities) és üzleti partnereik (business associates) kezelnek. A teljes szöveg: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

A Rediacc technikai biztosítékokat nyújt. A HIPAA-megfeleléshez irányelvek, kockázatelemzés, képzés és megállapodások is kellenek, amelyeket semmilyen szoftver nem biztosít.

## Technikai biztosítékok

| Követelmény | Hivatkozás | A Rediacc képessége |
|-------------|-----------|--------------------|
| Hozzáférés-szabályozás | 45 CFR 164.312(a) | SSH-kulcsos hitelesítés, korlátozott hatókörű API-tokenek IP-kötéssel, elkülönítés az adattárak között. |
| Auditellenőrzés | 45 CFR 164.312(b) | Az auditnapló a hitelesítést, az API-tokeneket, a konfigurációtárat, a licencelést és a gépműveleteket fedi le, felhasználónkénti és csapatonkénti áttekintéssel és JSON-exporttal. |
| Integritás | 45 CFR 164.312(c) | A forkok a módosítás előtti eredeti adatokról megőriznek egy másolatot. Az `rdc repo admin validate` ellenőrzi a titkosított adattárat, annak fájlrendszerét és konfigurációját. |
| Titkosítás | 45 CFR 164.312(a)(2)(iv) | Minden adattár saját kulccsal, nyugalmi állapotban titkosítva van. A konfigurációtár a kliensoldalon titkosított. |
| Az átvitel biztonsága | 45 CFR 164.312(e) | A távoli műveletek SSH-n keresztül futnak, a biztonsági mentések pedig titkosított köteteket visznek át. |

## Adminisztratív és fizikai biztosítékok

| Követelmény | A Rediacc képessége |
|-------------|--------------------|
| Munkatársak hozzáférése | Korlátozott hatókörű API-tokenek és csapatalapú hozzáférés; a csapatból való eltávolításkor a tokeneket visszavonja a rendszer. |
| Biztonsági incidensek | Az auditnapló rögzíti, ki mit tett azoknál a műveleteknél, amelyeket lefed. A fizetős csomagok forgalmi rekordjai, amelyek a mennyiséget és a célt mutatják, a tartalmat nem, a Rediacc által üzemeltetett fiókokban tervben vannak, de még nem elérhetők. HIPAA-specifikus jelentés nem készül. |
| Vészhelyzeti tervezés | Titkosított, több célhelyre irányuló biztonsági mentés az `rdc repo push` és `rdc repo pull` parancsokkal, valamint forkok a helyreállításhoz. |
| Létesítmény- és eszközbiztonság | A gépek felett az ügyfél rendelkezik. A leválasztott adattár titkosított kötet, amely a hitelesítő adatok nélkül nem olvasható. |

## Üzleti partneri megállapodások (BAA)

A Rediacc szoftver az ügyfél infrastruktúráján fut. Az adattárak adatai nem haladnak át a Rediacc rendszerein, kivéve az üzemeltetett tárhelyre készülő biztonsági mentéseket, amelyeket az ügyfélnél lévő kulcsok titkosítanak, valamint azt, amit [az üzemeltetett parancsszolgáltatás](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) és az AI-csevegés beolvas, amikor az ügyfél használja őket. A Rediacc maga nem kínál BAA-t. A Rediacc AI nem használható egészségügyi adatokkal. BAA-ra jellemzően az infrastruktúra-szolgáltatóval, például felhő- vagy kolokációs szolgáltatóval van szükség.

A választható konfigurációtár a kliensoldalon titkosított konfigurációkat a Rediacc fiókkiszolgálóján keresztül szinkronizálja, amely nem tudja visszafejteni őket. Hogy a Rediacc fiókszolgáltatásához szükség van-e BAA-ra, az attól függ, mit tárol benne a szervezet. A PHI-t tartsa távol a konfigurációs bejegyzésektől, az adattárnevektől és a címkéktől, és az álláspontot egyeztesse jogásszal.

## Fejlesztési másolatok

Egy PHI-t tartalmazó adattár forkja is tartalmaz PHI-t. A Rediaccfile `up()` horgai a fork után a szervezet saját szkriptjeit futtathatják a PHI és a tokenek eltávolítására. A Rediacc maga nem anonimizálja az adatokat, ezért ellenőrizze az eredményt, mielőtt a fejlesztők használják a másolatot.

## Kapcsolódó oldalak

- [Megfelelőségi áttekintés](/hu/docs/legal-overview)
- [Konfigurációtár](/hu/docs/config-storage)
- [Biztonsági modell](/hu/docs/security-model)
