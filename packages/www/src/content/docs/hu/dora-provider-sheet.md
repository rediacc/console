---
title: "DORA szolgáltatói adatlap"
description: "Azok a szolgáltatói adatok, amelyeket egy pénzügyi szervezet a DORA szerinti információs nyilvántartásába átvesz: jogi azonosság, szolgáltatások, az adatok helye, alvállalkozók, értesítési határidők és irányadó jog."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: hu
sourceHash: "367e2d8e5ac3e08f"
---

Ez az adatlap azt sorolja fel, amit egy [(EU) 2022/2554 rendelet](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) hatálya alá tartozó pénzügyi szervezet egy harmadik fél IKT-szolgáltatóról rendszerint átvesz az információs nyilvántartásába ((EU) 2024/2956 végrehajtási rendelet, B_02.02, B_05.01 és B_05.02 sablon). Azt írja le, amit a Rediacc ma nyújt. A tervezett, még nem elérhető elemek tervezettként vannak jelölve. A szolgáltatás besorolása, a kritikusság értékelése és maga a nyilvántartás a pénzügyi szervezet feladata. A szabályozási megfeleltetést lásd: [NIS2 és DORA](/hu/docs/legal-nis2-dora).

## A szolgáltató azonosító adatai

| Mező | Érték |
|---|---|
| Hivatalos név | {{legalName}} |
| Bejegyzés országa | Észtország |
| Nyilvántartás | {{registerName}} |
| Nyilvántartási kód | {{registryCode}} |
| EUID | Az észt cégnyilvántartási kivonattal még egyeztetendő; kérésre megadjuk |
| Közösségi adószám | {{vatNumber}} |
| Bejegyzett cím | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Észtország |
| LEI | Nincs |

## Szolgáltatások és az adatok helye

### Szolgáltatások és nyilvántartási típusok

| Szolgáltatás | Mi ez | Szolgáltatástípus a nyilvántartásban |
|---|---|---|
| Üzemeltetett fiókszolgáltatás | A fiókportál és az API a `<region>.rediacc.cloud` címen: bejelentkezés, szervezetek, előfizetések, licenckiadás, titkosított konfigurációtár, üzemeltetett mentési tárhely, incidensnyilvántartás, az üzemeltetett parancsszolgáltatás és az AI-asszisztens. | S19, üzemeltetett szolgáltatás |
| Helyszíni szoftver | Az `rdc` CLI és a kiszolgálón futó Rediacc ügynök, amelyet a pénzügyi szervezet a saját gépein futtat. Az adattárak adatai ezeken a gépeken maradnak. | S13 (szoftverlicenc), támogatás vásárlása esetén S03 (IKT-projektmenedzsment és támogatás) is |

Az, hogy mely sorok alkalmazandók, attól függ, mit használ a pénzügyi szervezet. A nyilvántartási típusok javasolt megfeleltetések. A végső választás a szervezeté a saját nyilvántartási szabályai szerint.

### Helyszíni lehetőség

Az adattárak, a Docker-démonjaik és adataik a pénzügyi szervezet által üzemeltetett gépeken futnak, az `rdc` pedig SSH-n éri el őket. A Rediacc a futó adattárak adatait csak ott dolgozza fel, ahol a szervezet [az üzemeltetett parancsszolgáltatást](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) vagy az AI-asszisztenst használja. Az üzemeltetett biztonsági mentéseket, ha használják őket, a Rediacc az ügyfélnél lévő kulcsokkal titkosítva tárolja. Az üzemeltetett fiókszolgáltatás használata a licenc-, konfigurációs és mentési funkciókhoz továbbra is választható. Lásd: [Architektúra](/hu/docs/architecture) és [Adatszuverenitás](/hu/docs/legal-data-sovereignty).

### Az adatok helye

Egy fiók egyetlen régióban található, és ott is marad. A régiót a regisztrációkor kell kiválasztani, és utólag nem módosítható.

| Régió | Domain | Hely | Elhelyezési garancia |
|---|---|---|---|
| Európa | `eu.rediacc.cloud` | Európai Unió | A konfiguráció, az üzemeltetett mentések és az auditfájlok tárolása EU-joghatóság alatt, a Cloudflare által kikényszerítve. Az adatbázis elhelyezése helyjavaslat. |
| Egyesült Államok | `us.rediacc.cloud` | Észak-Amerika keleti része | Helyjavaslatok, a legjobb szándék szerint |
| Ázsia és a csendes-óceáni térség | `asia.rediacc.cloud` | Ázsia és a csendes-óceáni térség | Helyjavaslatok, a legjobb szándék szerint |

A helyek Cloudflare-régiók, nem megnevezett adatközpontok. Az ázsiai és csendes-óceáni régió tranzakciós e-mailjei az EU végpontról indulnak. A részletek: [Adatrégiók](/hu/docs/data-regions).

## Alvállalkozók és értesítési határidők

### Alvállalkozók

A lista megegyezik az [Adatfeldolgozási megállapodás](/hu/data-processing-agreement) 7. szakaszával. Minden tétel a Rediacc közvetlen alvállalkozója (a láncban 1. szint). Az Adatfeldolgozási megállapodás mélyebb szintet nem nevez meg.

| Alvállalkozó | Ország | Szint | Feladat |
|---|---|---|---|
| Cloudflare, Inc. | Egyesült Államok; globális hálózat | 1 | A fiókportál és az API (Workers), a fiókadatbázis (D1), a Rediacc által üzemeltetett mentési tárhely és az objektumtárhely (R2) üzemeltetése, tartalomszolgáltatás, DNS, az űrlapok botvédelme (Turnstile), az üzemeltetett parancsszolgáltatás és az AI-asszisztens konténerei, valamint a tevékenységi jelentések tárolása (Analytics Engine). Csak ha az ügyfél elfogadta a Rediacc AI-ról szóló szöveget: a csevegés továbbítása az Anthropichoz (AI Gateway), valamint e kérések naplója, kérdések és válaszok nélkül |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | A fiók régióját kiszolgáló AWS-régió | 1 | Tranzakciós e-mailek kézbesítése, például bejelentkező linkek, értesítések és számlák |
| Hostinger | Európai Unió (virtuális kiszolgálók) | 1 | Telemetria- és megfigyelhetőségi végpont, amely telemetriaadatokat és szolgáltatásnaplókat fogad |
| Anthropic Ireland, Limited | Írország; adatkezelés az Egyesült Államokban, Európában, Ázsiában és Ausztráliában, tárolás az Egyesült Államokban; biztonsági vizsgálatokhoz, támogatáshoz és biztonsági incidensek esetén más olyan országokban is, ahol az Anthropic vagy cégcsoportja működik | 1 | Csak ha az ügyfél elfogadta a Rediacc AI-ról szóló szöveget: a csevegés megválaszolása AI-modellel |

Az a modellszolgáltató, amelyet az ügyfél az AI-asszisztenshez vagy a saját AI-ügynökéhez kapcsol, nem alvállalkozó, mert az ügyfél választja ki, és ő áll vele szerződésben. A Rediacc AI szolgáltatói alvállalkozók, mert a Rediacc választja ki őket, és ő áll velük szerződésben.

### Értesítési határidők

| Esemény | Határidő |
|---|---|
| Alvállalkozó felvétele vagy cseréje | Legalább 30 nappal a változás előtt, az Adatfeldolgozási megállapodás frissítésével és a fiók e-mail-címére küldött értesítéssel. Az ezen időszakon belül tett észszerű kifogás az érintett szolgáltatások megszüntetéséhez vezethet az előre kifizetett díjak visszatérítésével. A Rediacc AI esetében a tulajdonos vagy adminisztrátor a Rediacc AI szövegének elfogadásával felhatalmazást ad az abban megnevezett két cégre, és azok attól a pillanattól dolgozhatnak. |
| Az Általános Szerződési Feltételek lényeges módosítása | Legalább 30 nappal a hatálybalépés előtt |
| Árváltozás | Legalább 30 nappal (havi) vagy 60 nappal (éves) az előtt a számlázási időszak előtt, amelyben alkalmazandó |
| Lényeges szerződésszegés orvoslása a megszüntetés előtt | 30 nap a szöveges formában küldött értesítés után |
| Fiókadatok exportja a megszüntetés után | 30 napon belül, ezután törlés az aktív rendszerekből |
| Biztonsági incidens a Rediacc oldalán | Korai előrejelzés 24 órán belül és bejelentés 72 órán belül attól számítva, hogy a Rediacc tudomást szerzett róla. Zárójelentés a bejelentéstől számított egy hónapon belül, aktívan kihasznált sebezhetőségnél pedig legkésőbb 14 nappal azután, hogy elérhetővé vált a javító vagy enyhítő intézkedés. Lásd: [Biztonsági incidensek kezelése](/hu/docs/security-incident-response). |

A Rediacc legjobb szándéka szerint törekszik arra, hogy az incidensről való saját tudomásszerzésétől számított 4 órán belül első értesítést küldjön az aláírt DORA-kiegészítéssel rendelkező szervezeteknek. Amíg nincs megnevezett helyettes és második riasztási útvonal, ez legjobb szándék szerinti törekvés marad, nem garancia. A 24 órás korai előrejelzés minden szervezetre vonatkozik.

## Irányadó jog

Az Általános Szerződési Feltételekre az Észt Köztársaság joga irányadó. A Feltételek vitarendezési rendelkezéseinek fenntartásával a tallinni Harju megyei bíróság (Harju Maakohus) kizárólagos illetékességgel rendelkezik. A választottbírósági szakasz csak azokra az ügyfelekre vonatkozik, akiknek a fő üzleti tevékenységi helye az Egyesült Államokban van.

## Incidensértesítések és kapcsolattartás

### Kapcsolattartás incidensek esetén

| Cél | Kapcsolat |
|---|---|
| Biztonsági incidensek és sebezhetőségi bejelentések | [security@rediacc.com](mailto:security@rediacc.com) |
| Szerződéses, adatvédelmi és alvállalkozói kérdések | [contact@rediacc.com](mailto:contact@rediacc.com) |

A Rediacc incidensértesítései az érintett szervezet tulajdonosaihoz és adminisztrátoraihoz a portálon és e-mailben, a biztonsági kapcsolattartójához pedig e-mailben jutnak el. Aláírt DORA-kiegészítés esetén a szervezet DORA-kapcsolattartói címe is megkapja az e-mailt, ha be van állítva ilyen. Minden értesítés a hivatalos nevével és nyilvántartási kódjával nevezi meg a Rediaccot, a pénzügyi szervezet saját jelentéstételéhez.

### Ami a pénzügyi szervezet feladata marad

- Az információs nyilvántartás és a kritikusság értékelése.
- Az incidensek besorolása és annak eldöntése, mit nyújt be az illetékes hatósághoz.
- Az adatlapon túli szerződéses feltételek, a tesztelési program és a vezető testületre vonatkozó információk.
