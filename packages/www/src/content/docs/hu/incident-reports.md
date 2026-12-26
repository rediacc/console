---
title: "Incidensjelentések: szakaszos, aláírt és ellenőrizhető"
description: "Készítse el egy incidens korai előrejelzését, bejelentését és zárójelentését JSON, STIX 2.1 vagy PDF formátumban, aláírva és ellenőrizhetően, a mezőket a NIS2 és a GDPR rendelkezéseihez rendelve."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: hu
sourceHash: "e5e95424f08100dd"
---

# Incidensjelentések

Egy rögzített incidensből ([Incidenskezelés](/hu/docs/incident-response)) három, egymásra épülő jelentés készül, amelyeket a hatóságnál lehet benyújtani. A jelentések a Rediacc által üzemeltetett fiókokban tervben vannak, de még nem elérhetők. A Rediacc a dokumentumokat a bizonyítékokból állítja elő. Annak megítélése, hogy egy incidens jelentős-e vagy bejelentendő-e, az ügyfélé marad, és ezt minden jelentés ki is mondja. A Rediacc semmit sem nyújt be az ügyfél nevében.

## Szakaszok

Minden szakasz átveszi az előző szakasz fejezeteit.

| Szakasz | Határidő | Amit hozzáad |
|---|---|---|
| Korai előrejelzés | 24 órával a tudomásszerzés után | Fejléc, idővonal, kompromittálódásra utaló jelek, rosszindulatú cselekmény gyanúja és feltételezett határokon átnyúló hatás |
| Bejelentés | 72 órával a tudomásszerzés után | Kezdeti értékelés, adatokra gyakorolt hatás és ATT&CK-technikák |
| Zárójelentés | Egy naptári hónappal a bejelentés után | Kiváltó ok és enyhítő intézkedések |

A zárójelentés a bejelentés után következik, ezért előbb a bejelentést készítse el. Minden ténynél szerepel, honnan ismert: a bizonyítékokban megfigyelt, az ügyfél által beírt vagy kikövetkeztetett. A kikövetkeztetett tényhez megbízhatósági szint és indoklás tartozik. Az értékelést, az adatkategóriákat, a tagállamokat, a feltételezett okot, a megtett intézkedéseket, a kapcsolattartót és a technikákat az incidens oldalán kell megadni a készítés előtt.

## Jelentés készítése

Ahol a jelentések elérhetők, így készülnek:

1. Nyissa meg az incidens oldalát, és töltse ki a szakaszhoz tartozó, ügyfél által megadandó adatokat.
2. Töltse le a szakaszt a kívánt formátumban, vagy futtassa:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

A `--format` csak a `--stage` kapcsolóval együtt használható, alapértéke `json`. A fájl a jelentés azonosítójáról kapja a nevét.

| Formátum | Felhasználás |
|---|---|
| JSON | A mérvadó, ellenőrizhető forma |
| STIX 2.1 | Kompromittálódásra utaló jelek csomagja fenyegetéselemző eszközökhöz |
| PDF | Olvasható dokumentum a felelősségkizáró nyilatkozattal, QR-kóddal és minden láblécben a jelentés hashével |

A PDF-jelentések a webhely minden nyelvén elérhetők.

## Jelentés ellenőrzése

Minden jelentés alá van írva, így az aláírás utáni bármilyen módosítás kiderül. Háromféle ellenőrzés létezik:

- **Ellenőrző oldal.** A PDF-en lévő QR-kód ezt a címet nyitja meg: `/account/verify/report/<id>`. Az ellenőrzés a böngészőben fut, és semmi sem töltődik fel. A JSON-fájlt az oldal teljes egészében ellenőrzi. A PDF-et csak a jelentés hashével lehet egyeztetni, ezért azt a JSON-fájlt ellenőrizze, amelyből készült.
- **CLI.** JSON-jelentéshez:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  A parancs `1` kilépési kóddal lép ki, ha a tartalom vagy az aláírás nem egyezik.
- **Bizonyítékpecsét.** Minden jelentésben szerepel a **Bizonyítékok ellenőrzése** művelet eredménye az adott időablakra.

## Mezőmegfeleltetés

A jelentés mezői a NIS2 23. cikkének (4) bekezdéséhez és a GDPR 33. cikkének (3) bekezdéséhez vannak rendelve, így a tartalom újragépelés nélkül átvihető. A DORA súlyos incidensekre vonatkozó sablonja ((EU) 2025/302 végrehajtási rendelet, I. melléklet) külön jelentéskészlet, saját számozott mezőkkel, és nem a NIS2 szakaszaiból képződik le. A tudomásszerzés időpontja például a NIS2 23. cikk (4) bekezdés a) pontjának és a GDPR 33. cikk (1) bekezdésének, az események időrendje pedig a 23. cikk (4) bekezdés d) pontjának és a 33. cikk (3) bekezdés a) pontjának felel meg. Ha egy mezőnek valamelyik szabályozásban nincs párja, a jelentés megindokolja, miért.

## Amit a jelentés nem állít

- A forgalmi rekordok a mennyiséget és a célt bizonyítják, a tartalmat nem.
- Annak megítélése, hogy az incidens jelentős-e vagy bejelentendő-e, az ügyfélé.

## Kapcsolódó oldalak

- [Incidenskezelés](/hu/docs/incident-response)
- [Forenzika](/hu/docs/forensics)
- [Biztonsági incidensek kezelése](/hu/docs/security-incident-response)
