---
title: "Incidenskezelés: kivizsgálás, rögzítés és bizonyítékok megőrzése"
description: "Indítson vizsgálatot egy adattáron vagy gépen, ellenőrizze a bizonyítékokat, rögzítse az incidenst, hogy a bizonyítékok befagyjanak, és elinduljon a 24 órás és a 72 órás határidő, majd exportálja rdc-vel."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: hu
sourceHash: "6d60d39c552007d6"
---

# Incidenskezelés

Ez a folyamat az ügyfél saját adattáraiban történt incidensre vonatkozik. A [Forenzika](/hu/docs/forensics) oldalon leírt nyilvántartásokat használja. A Rediacc által üzemeltetett fiókokban ezek a nyilvántartások tervben vannak, de még nem elérhetők. A Rediacc saját rendszereiben történt incidenseket a [Biztonsági incidensek kezelése](/hu/docs/security-incident-response) oldal szerint kezeljük.

## Hozzáférés

A vizsgálathoz fizetős csomag és tulajdonosi vagy adminisztrátori szerepkör kell. A vizsgálat megnyitásához friss, megismételt hitelesítés kell. A vizsgálat ezután 60 percig marad nyitva. A rendszer minden megtekintést naplóz. A Rediacc támogatása csak az ügyfél által kiadott engedéllyel látja az adatokat, amely legfeljebb 7 napig érvényes, és bármikor visszavonható.

A CLI-s olvasáshoz a `forensics:read` hatókör, a rögzítéshez és a lezáráshoz az `incident:manage` hatókör kell. A tulajdonosok és adminisztrátorok mindkettőt a portálon, emelt szintű böngészős jóváhagyás után kapják meg.

## Az idővonal olvasása

A portálon a **Vizsgálat** először egy alkalmazást vagy kiszolgálót és egy időszakot kér. A lista megjelöli azokat, amelyek még nem küldtek bejegyzést. Az alkalmazás és a kiszolgáló oldalán is van **Vizsgálat** gomb, amely egyenesen az idővonalukra visz.

A Vizsgálat oldal egy adattár vagy gép auditeseményeit, futásait, hálózati adatfolyamait, fájlmegnyitásait és rendellenességeit egyetlen idővonalba fűzi össze, legfeljebb 31 napos időablakra. A bizonyíték nélküli szakasz hiányt jelző sorként jelenik meg, a gép és az ok megnevezésével. Ugyanezek az adatok a CLI-ből is elérhetők:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

A `--since` és az `--until` egy ISO 8601 időpontot vagy a jelentől visszaszámított időtartamot fogad el, például `90m`, `24h` vagy `7d`. Az alapértelmezett időablak az utolsó 24 óra.

## A bizonyítékok ellenőrzése

A **Bizonyítékok ellenőrzése** a böngészőben újraszámítja az időablak hashláncait, és felsorol minden hiányt és módosítást. A 2 GiB-ot meghaladó bizonyítékanyag túl nagy a böngészőnek, ezért azt egy könyvtárból ellenőrizze:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

A parancs `1` kóddal lép ki, ha hiányt vagy módosítást talál. A `--machine-key` egy 64 karakteres gépkulcsot ad meg a könyvtáron kívülről, és többször is használható.

## Incidens rögzítése

A rögzítés befagyasztja a bizonyítékokat: a rendszer feljegyzi az incidenst az időablakkal, a rögzítő személlyel és a tudomásszerzés időpontjával, az időablakot megvédi a törléstől, az adattárról `incident-<id>` címkéjű pillanatképként forkot készít, az adatrögzítést pedig `full` szintre kapcsolja.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

A tudomásszerzés pillanatában három határidő indul el. Ez az időpont megadható a rögzítésnél korábbinak, de későbbinek soha:

| Határidő | Esedékesség |
|---|---|
| Korai előrejelzés | 24 órával a tudomásszerzés után |
| Bejelentés | 72 órával a tudomásszerzés után |
| Zárójelentés | Egy naptári hónappal a bejelentés után |

Az `rdc incident status [id]` minden határidőt függőben lévőként, 6 órán belül esedékesként, lejártként vagy teljesítettként mutat.

Ha egy gépen végzett lépés sikertelen, a bejegyzés megmarad, a parancs `1` kóddal lép ki, és megnevezi azt a parancsot, amely csak a sikertelen lépéseket ismétli meg:

```bash
rdc incident declare mail --resume <id>
```

A `--resume` megtartja az eredeti időablakot és tudomásszerzési időpontot, ezért nem használható együtt a `--since`, az `--until` és az `--aware-at` kapcsolóval.

## A bizonyítékok exportálása

```bash
rdc incident export <id> --out ./incident-evidence
```

Az exportált anyag tartalmazza az incidens bejegyzését, az idővonalat és a nyers bizonyítékfájlokat. A parancs közben ellenőrzi a láncokat, az eredmény a `verification.json` fájlba kerül. A parancs `1` kóddal lép ki, ha a bizonyítékok hiányt vagy módosítást mutatnak. A `--stage` kapcsolóval ehelyett aláírt jelentést ír ([Incidensjelentések](/hu/docs/incident-reports)).

## Incidens lezárása

```bash
rdc incident close <id>
```

A bizonyítékok védelme a lezárás után 30 nappal szűnik meg.

## Kapcsolódó oldalak

- [Forenzika](/hu/docs/forensics)
- [Incidensjelentések](/hu/docs/incident-reports)
- [Biztonsági incidensek kezelése](/hu/docs/security-incident-response)
