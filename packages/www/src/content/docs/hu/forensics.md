---
title: "Forenzika: bizonyítékok egy feltört adattáron belülről"
description: "Rögzítse adattáranként a hálózati folyamokat és az érzékeny fájlmegnyitásokat a választott rögzítési szinten, aláírt, láncolt bizonyítékként, amely túléli a feltörést."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: hu
sourceHash: "a4fb641949a85020"
---

# Forenzika

A forenzika két kérdésre válaszol, ha egy adattáron belüli szoftvert feltörtek: mikor vittek el adatot, és milyen adatot. A Rediacc nem tudja befoltozni egy harmadik féltől származó szoftver rését, ezért olyan bizonyítékot rögzít, amely túléli a feltörést. A gépen futó gyűjtő az adattáron kívülre írja a bejegyzéseket, amelyek olyan tárhelyre kerülnek, amelyet az ügyfél adminisztrátorai nem tudnak módosítani. A Rediacc által üzemeltetett fiókokban ez a tárhely tervben van, de még nem elérhető, ezért ott nem őrzünk bejegyzéseket.

A bejegyzések a mennyiséget, a célt és az időzítést bizonyítják, a tartalmat nem. Az [incidenskezelési munkafolyamat](/hu/docs/incident-response) ezeket olvassa, az [incidensjelentések](/hu/docs/incident-reports) pedig aláírt dokumentummá alakítják őket a hatóság számára.

## Mi kerül rögzítésre

A rögzítés adattáranként történik.

| Bejegyzés | Tartalom |
|---|---|
| Hálózati folyam | Időpont, folyamat, célcím és port, protokoll, kimenő és bejövő bájtok, DNS-név, ASN és ország, ha ismert |
| Fájlmegnyitás | Időpont, folyamat és útvonal, az érzékeny listán szereplő útvonal esetén |
| Életjel | Minden kötegben aláírt jelölés, így a leállt gyűjtő hézagként látszik, nem csendként |

Az alapértelmezett érzékeny lista a `.env` fájlokat, kulcsokat, tanúsítványokat, jelszóadatbázisokat és adatbázis-mentéseket (dump) fedi le. Az adattár bővítheti vagy lecserélheti a listát. A hasznos adatok és a fájlok tartalma soha nem kerül rögzítésre.

## A rögzítési szint beállítása

Minden adattárnak egy szintje van. A magasabb szint mindent rögzít, amit az alacsonyabb.

| Szint | Rögzített adat |
|---|---|
| `basic` | 5 percenként összegzés célonként, portonként és protokollonként |
| `standard` | Percenként folyambejegyzés, folyamattal és DNS-névvel |
| `full` | A standard szint, plusz az érzékeny útvonalak fájlmegnyitásai |

```bash
rdc forensics level mail standard
```

A szintet a csomag tartalma korlátozza, és a forenzikai keret nélküli csomag semmit sem rögzít. A forenzika csak fizetős csomagokban érhető el, és magasabb csomagra váltáskor nincsenek korábbi adatok. Egy csomag forenzikai kvótája a mentési tárhely kvótájának negyede ([Árak](/hu/pricing)).

Az az adattár, amelynek kimenő forgalma messze a saját megszokott szintje fölé ugrik, automatikusan 24 órára `full` szintre vált ([Forenzika: észlelés](/hu/docs/forensics-detection)).

## Kvóta és megőrzés

Ha a kvóta betelik, először a legrégebbi bejegyzések törlődnek. A legfrissebb 7 nap zárolva van, és soha nem törlődik. Ha már a zárolt bejegyzések is meghaladják a kvótát, a rendszer elutasítja az új kötegeket, és a szint `basic` értékre csökken, ha a várható beérkező adat nem férne el. A tulajdonosok és adminisztrátorok értesítést kapnak a kvóta 80 százalékánál, a `basic` szintre csökkentéskor és elutasításkor.

A rögzített incidensbe tartozó bejegyzéseket a rendszer az incidens lezárása utáni 30 napig megtartja ([Incidenskezelés](/hu/docs/incident-response)).

## Sértetlenség

A gép 30 másodpercenként, kötegekben továbbítja a bejegyzéseket. Minden köteget aláír, és az előzőhöz láncol, így egy törölt vagy módosított köteg megszakítja a láncot. A gép hozzáadhat bejegyzéseket, de nem írhatja felül és nem törölheti őket. A kapcsolat kiesése alatt a kötegek helyben várakoznak. A napi auditfájlok ugyanígy láncolódnak.

Az `rdc forensics verify` és a vizsgálat oldalán lévő **Bizonyítékok ellenőrzése** gomb újraszámolja a láncokat, és felsorol minden hézagot vagy módosítást.

## Mit olvashat a Rediacc

A fiókkiszolgáló olvassa a célcímeket, portokat, folyamatneveket, DNS-neveket, bájtszámokat és az érzékeny fájlútvonalakat, mert az idővonalhoz és az észleléshez ezek kellenek. A bejövő kapcsolatok klienscímei csonkítva tárolódnak, 30 nap után teljesen törlődnek, és a lánc ezután is ellenőrizhető. A kimenő célcímek egészben maradnak, mert ezek a bizonyíték.

Az ügyfelek a bejegyzéseket vizsgálaton keresztül olvassák, amelyhez fizetős csomag, tulajdonosi vagy adminisztrátori szerepkör és friss újbóli hitelesítés kell. Minden megtekintés bekerül az auditnaplóba. A Rediacc támogatása csak az ügyfél által kiadott, időkorlátos engedély alapján látja a forenzikai adatokat. A feldolgozás feltételei az [adatfeldolgozási megállapodásban](/hu/data-processing-agreement) találhatók.

## Kapcsolódó oldalak

- [Forenzika: észlelés](/hu/docs/forensics-detection)
- [Incidenskezelés](/hu/docs/incident-response)
- [Incidensjelentések](/hu/docs/incident-reports)
