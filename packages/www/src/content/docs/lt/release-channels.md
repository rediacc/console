---
title: "Laidų kanalai"
description: "Kuo skiriasi Edge ir Stable ir kurį kanalą naudoti."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: lt
sourceHash: "ae269d80d87b7991"
---

Rediacc CLI atnaujinimai platinami dviem kanalais: **Stable** ir **Edge**. Abu jungiasi prie to paties produkto, todėl paskyra, jos planas ir ribos abiejuose vienodi. Kanalai skiriasi tik tuo, kaip greitai nauja laida pasiekia diegimą.

## Kanalų palyginimas

| | Stable | Edge |
|---|---|---|
| **Išleidimo dažnumas** | Po 7 dienų išbandymo Edge kanale | Po kiekvieno suliejimo į main |
| **Tinka** | Gamybinei aplinkai ir mokamiems darbo krūviams | Ankstyvai prieigai ir vertinimui |
| **Kompromisas** | Naujausios funkcijos atsiranda iki 7 dienų vėliau | Naujesnis, mažiau išbandytas kodas |
| **Planai, ribos, paskyra ir duomenys** | Tie patys | Tie patys |

Numatytasis kanalas yra Edge: diegimo scenarijai ir `rdc update` naudoja jį, jei kanalas nepasirinktas ar dar neįrašytas konfigūracijoje. Gamybinei aplinkai ir mokamiems darbo krūviams pasirinkite Stable. Kritinės skubios pataisos gali būti išleistos į Stable nelaukiant išbandymo pabaigos.

## Kaip vyksta perkėlimas į Stable

1. Kiekvienas suliejimas į main iškart išleidžiamas į Edge.
2. Po 7 dienų Edge kanale laida perkeliama į Stable.
3. Kritinė skubi pataisa gali patekti į abu kanalus iškart.

Todėl Stable nuo Edge atsilieka daugiausia 7 dienomis, o klaidos pastebimos per išbandymo laikotarpį, dar prieš patekdamos į Stable.

## Vienas produktas, du kanalai

Paskyra yra savo duomenų regione (`eu.rediacc.cloud`, `us.rediacc.cloud` arba `asia.rediacc.cloud`), kad ir kuris kanalas naudojamas. Keičiant kanalą paskyra, jos duomenys ir prenumerata nepaliečiami. Žr. [Duomenų regionai](/lt/docs/data-regions).

## Kanalo keitimas

CLI naudoja diegiant pasirinktą kanalą. Kiekvieno kanalo diegimo komandos, paketų tvarkytuvės sąranka ir Docker žymos pateiktos puslapyje [Diegimas](/lt/docs/installation). Įdiegtą CLI perjunkite taip:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Versijų politika

Diegimo vyriausiasis administratorius puslapyje **/account/admin/version-policy** nustato seniausias klientų versijas, kurias paslauga priima, todėl laidos galima atsisakyti nelaukiant, kol atsinaujins visi diegimai. Kiekvienas kliento tipas (CLI, darbalaukio ir žiniatinklio) turi savo eilutę.

1. Prie **Add policy for:** esantis mygtukas **Add** su kliento tipo pavadinimu atveria naują eilutę tipui, kuris jos neturi.
2. **Edit** nustato **Min Version**, už kurią senesnio kliento paslauga neaptarnauja, ir **Warn Version**, už kurią senesniam klientui nurodoma atsinaujinti.
3. **Save**, o naujoje eilutėje **Add**, įrašo pakeitimą su laiku ir jį atlikusiu administratoriumi.

## Susiję puslapiai

- [Diegimas](/lt/docs/installation)
- [Duomenų regionai](/lt/docs/data-regions)
