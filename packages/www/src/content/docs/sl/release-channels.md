---
title: "Kanali izdaj"
description: "V čem se razlikujeta Edge in Stable in kateri kanal uporabljati."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: sl
sourceHash: "ae269d80d87b7991"
---

Rediacc posodobitve CLI izdaja prek dveh kanalov, **Stable** in **Edge**. Oba se povezujeta z istim izdelkom, zato so uporabniški račun, njegov paket in omejitve v obeh enaki. Kanala se razlikujeta samo po tem, kako hitro izdaja pride do postavitve.

## Primerjava kanalov

| | Stable | Edge |
|---|---|---|
| **Ritem uvajanja** | Po 7-dnevnem preizkušanju v Edge | Vsaka združitev v main |
| **Najprimernejši za** | Produkcijo in plačljive delovne obremenitve | Zgodnji dostop in preizkušanje |
| **Kompromis** | Najnovejše funkcije pridejo do 7 dni pozneje | Novejša, manj preizkušena koda |
| **Paketi, omejitve, uporabniški račun in podatki** | Enako | Enako |

Edge je privzeti kanal: namestitveni skripti in `rdc update` ga uporabljajo, razen če izberete kanal ali je ta že shranjen v konfiguraciji. Za produkcijo in plačljive delovne obremenitve izberite Stable. Kritični nujni popravki se lahko izdajo v Stable brez čakanja na preizkusno obdobje.

## Kako poteka napredovanje

1. Vsaka združitev v main se takoj izda v Edge.
2. Po 7 dneh v Edge izdaja napreduje v Stable.
3. Kritičen nujni popravek gre lahko v oba kanala hkrati.

Stable zato za Edge zaostaja največ 7 dni, preizkusno obdobje pa ujame regresije, preden pridejo vanj.

## En izdelek, dva kanala

Uporabniški račun je v svoji podatkovni regiji (`eu.rediacc.cloud`, `us.rediacc.cloud` ali `asia.rediacc.cloud`) ne glede na kanal. Preklop kanala nikoli ne vpliva na uporabniški račun, njegove podatke ali naročnino. Glejte [Podatkovne regije](/sl/docs/data-regions).

## Preklop kanala

CLI uporablja kanal, izbran ob namestitvi. Ukazi za namestitev, nastavitev upravljalnika paketov in oznake Docker za posamezen kanal so v [Namestitvi](/sl/docs/installation). Za preklop že nameščenega CLI:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Pravila o različicah

Korenski skrbnik postavitve na **/account/admin/version-policy** določi najstarejše različice odjemalcev, ki jih storitev sprejme, tako da je mogoče izdajo umakniti iz uporabe, ne da bi čakali na posodobitev vsake postavitve. Vsaka vrsta odjemalca (CLI, namizni in spletni) ima svojo vrstico.

1. Gumb **Add** z imenom vrste odjemalca ob napisu **Add policy for:** odpre novo vrstico za vrsto odjemalca, ki je še nima.
2. **Edit** nastavi **Min Version**, pod katero storitev odjemalca zavrne, in **Warn Version**, pod katero odjemalec dobi sporočilo, naj se posodobi.
3. **Save**, v novi vrstici pa **Add**, zabeleži spremembo s časom in skrbnikom, ki jo je naredil.

## Povezane strani

- [Namestitev](/sl/docs/installation)
- [Podatkovne regije](/sl/docs/data-regions)
