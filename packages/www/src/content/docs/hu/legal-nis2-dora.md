---
title: "NIS2 és DORA"
description: "Hogyan kezeli a Rediacc az EU NIS2 kiberbiztonsági irányelv és a DORA digitális működési rezilienciáról szóló rendelet követelményeit."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 8
language: hu
sourceHash: "8703b08bc5497725"
---

A NIS2 és a DORA kiberbiztonsági és működési rezilienciára vonatkozó követelményeket ír elő a kritikus ágazatok és az EU pénzügyi szektora számára. A Rediacc műszaki kontrollokat és incidensbizonyítékokat biztosít. Az alapvető szervezetté minősítés, a kockázatértékelés és a bejelentések a szervezet feladatai maradnak.

## NIS2

Az [(EU) 2022/2555 irányelv](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) az „alapvető” és a „fontos” szervezetekre terjed ki.

| Követelmény | A Rediacc képessége |
|-------------|--------------------|
| Kockázatkezelés (21. cikk) | Adattáranként titkosítás nyugalmi állapotban, adattáranként elkülönítés, gépelérés csak SSH-n, auditnapló. |
| Incidenskezelés (21. cikk (2) bekezdés b) pont) | Az adattáranként rögzített hálózatifolyam-bejegyzések és a hozzájuk tartozó vizsgálati idővonal a fizetős csomagokhoz tervben vannak, de a Rediacc által üzemeltetett fiókokban még nem elérhetők. A folyambejegyzések a mennyiséget és a célt mutatják, a tartalmat nem. |
| Üzletmenet-folytonosság (21. cikk (2) bekezdés c) pont) | `rdc repo push` és `rdc repo pull` titkosított mentési célhelyekre, valamint forkok a visszagörgetéshez. |
| Ellátási lánc (21. cikk (2) bekezdés d) pont) | Az adattárak adatai az ügyfél gépein maradnak, kivéve az üzemeltetett biztonsági mentéseket és azt, amit [az üzemeltetett parancsszolgáltatás](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) és az AI-csevegés beolvas. Az üzemeltetett mentések titkosítva a Cloudflare, egy amerikai vállalat rendszerében tárolódnak. A Rediacc fiókszolgáltatása beszállító marad, hacsak nem az ügyfél üzemelteti. A Rediacc AI esetében az Anthropic további beszállító a láncban. |
| Hálózatbiztonság (21. cikk (2) bekezdés e) pont) | Adattáranként egy Docker-démon és hálózat. |
| Titkosítás (21. cikk (2) bekezdés h) pont) | Minden adattár nyugalmi állapotban titkosított, saját kulccsal. A konfigurációtár titkosítása a kliensoldalon történik. |
| Hozzáférés-szabályozás (21. cikk (2) bekezdés i) pont) | SSH-kulcsok, hatókörrel és IP-kötéssel ellátott API-tokenek, választható kétlépcsős hitelesítés. |
| Incidensbejelentés (23. cikk) | Az incidens rögzítése elindítja a 24 órás és a 72 órás határidőt. A zárójelentés egy hónapos határideje a bejelentéstől számít. |

### Incidensbejelentés

Az incidens rögzítése feljegyzi a tudomásszerzés pillanatát, és három határidőt indít tőle: 24 óra a korai előrejelzésre, 72 óra a bejelentésre, és a bejelentéstől számított egy naptári hónap a zárójelentésre. A szakaszonkénti aláírt jelentés PDF, JSON és STIX 2.1 formátumban, az irányelvhez tartozó mezőleképezéssel, a Rediacc által üzemeltetett fiókokban tervben van, de még nem elérhető.

Az ügyfél ítéli meg, hogy az incidens jelentős-e, és hogy mit küld a CSIRT-nek vagy az illetékes hatóságnak. A bejelentést is ő teszi meg. Lásd: [Incidenskezelés](/hu/docs/incident-response) és [Incidensjelentések](/hu/docs/incident-reports).

## DORA

Az [(EU) 2022/2554 rendelet](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) a bankokra, biztosítókra, befektetési vállalkozásokra és kriptoeszköz-szolgáltatókra terjed ki.

| Követelmény | A Rediacc képessége |
|-------------|--------------------|
| IKT-kockázatkezelés (6. cikk) | Titkosítás, elkülönítés, auditnapló és mentés mint műszaki kontrollréteg. |
| Védelem (9. cikk) | Adattáranként titkosítás nyugalmi állapotban, adattáranként elkülönítés, elérés csak SSH-n. |
| Észlelés (10. cikk) | A szokatlan forgalmat jelző anomáliaérzékelők tervben vannak, de a Rediacc által üzemeltetett fiókokban még nem elérhetők. Az auditnapló felhasználónkénti és csapatonkénti áttekintést támogat. |
| Reagálás és helyreállítás (11. cikk) | Forkok a visszagörgetéshez és a helyreállítás teszteléséhez, valamint több célhelyre történő mentés. |
| Harmadik féltől eredő IKT-kockázat (28-30. cikk) | Az adattárak adatai az intézmény infrastruktúráján maradnak, kivéve az üzemeltetett biztonsági mentéseket és azt, amit az üzemeltetett parancsszolgáltatás és az AI-csevegés beolvas. Az üzemeltetett mentések titkosítva a Cloudflare, egy amerikai vállalat rendszerében tárolódnak. A Rediacc fiókszolgáltatásának használatát ettől még IKT-szolgáltatásként nyilván kellhet tartani. |
| Rezilienciatesztelés (24-27. cikk) | Tesztelés forkon az éles rendszer helyett. |

### Tesztelés forkon

1. Forkolja az éles adattárat az `rdc repo fork` paranccsal.
2. Futtassa a teszteket a forkon.
3. Törölje a forkot az `rdc repo delete name:tag` paranccsal.

A fork ugyanazon a gépen lévő másolat, amely éles adatokat tartalmaz, ezért a hozzáférés-szabályozás és az esetleges adattisztítás ugyanúgy vonatkozik rá, mint az éles rendszerre.

## Kapcsolódó oldalak

- [Megfelelőségi áttekintés](/hu/docs/legal-overview)
- [Mentési célhelyek](/hu/docs/backup-destinations)
- [Biztonsági incidensek kezelése](/hu/docs/security-incident-response)
