---
title: "Spremljanje: stanje shrambe in preverjanje celovitosti"
description: "Preberite poročilo o stanju shrambe za kvoto, deljeni in sprostljivi prostor ter si oglejte rezultat tedenskega preverjanja celovitosti shrambe podatkov."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: sl
sourceHash: "11b9b44331887555"
---

# Spremljanje: stanje shrambe in preverjanje celovitosti

Repozitorij zasede disk samo za podatke, ki jih hrani, forki pa si nespremenjene podatke delijo z izvirnikom. Poročilo o stanju shrambe pokaže, koliko prostora v bazenu vsak repozitorij zares porabi, tedensko preverjanje celovitosti (scrub) pa odkrije tiho poškodbo podatkov.

## Poročilo o stanju shrambe

```bash
rdc machine status server-1 --storage-health
```

| Stolpec | Pomen |
|---|---|
| Quota | Največja velikost, do katere lahko repozitorij zraste |
| Allocated | Koliko repozitorij zdaj zaseda v bazenu |
| Unique | Podatki, ki pripadajo samo temu repozitoriju |
| Shared | Podatki, deljeni s forki in drugimi sorodnimi repozitoriji |
| Reclaimable | Dodeljen prostor, ki se ne uporablja več; [`rdc repo trim`](/sl/docs/repositories-storage#reclaim-space-with-trim) ga vrne. `-`, ko ni priklopljen |
| Discards | Ali se prostor, sproščen znotraj repozitorija, vrne v bazen |
| Divergence | Delež repozitorija, ki je samo njegov |
| Frag | Ocena razdrobljenosti; informativna |

Kvota in dodeljeni prostor se namenoma razlikujeta. Repozitorij s kvoto 20 GB, ki hrani 6 GB, v bazenu porabi približno 6 GB, zato lahko skupna kvota preseže velikost bazena.

Pod tabelo povzetek bazena prikaže stopnjo zapolnjenosti in koliko prostora zadržujejo posnetki stanja varnostnih kopij. Med varnostnim kopiranjem se njegov posnetek stanja še sklicuje na deljene podatke, zato brisanja in trim do konca cikla sprostijo manj prostora. Zastareli posnetki stanja po prekinjenih varnostnih kopiranjih se odstranijo samodejno ali z `rdc machine prune`. Drugi povzetek navaja navidezno velikost, edinstvene podatke, deljene podatke in učinkovitost. Učinkovitost blizu 100 % je pri mnogih forkih enega izvirnika običajna.

Pregled traja od 5 do 15 sekund.

### O razdrobljenosti

Stolpec Frag je pri obremenitvah s podatkovnimi zbirkami in vsebniki visok in ne napove hitrosti branja na diskih SSD. Ukaza za defragmentacijo namenoma ni: defragmentacija bi ustavila deljenje podatkov med forki in posnetki stanja in lahko močno poveča porabo bazena.

## Tedensko preverjanje celovitosti

Vsak stroj enkrat na teden preveri celovitost svoje shrambe podatkov, v nedeljo ob 02:00 po času stroja z naključnim zamikom do ene ure, z najnižjo prioriteto V/I (idle). Na SSD pričakujte približno 8 minut na 100 GB. Urnik se nastavi samodejno ob namestitvi ali posodobitvi agenta Rediacc.

Zadnji rezultat je prikazan kot `scrub_status` v `rdc machine status server-1 --system --output json`.

| Stanje | Pomen |
|---|---|
| `ok` | Zadnje preverjanje ni našlo napak |
| `never_run` | Preverjanje je na urniku, a se še ni izvedlo |
| `overdue` | Zadnje preverjanje je bilo pred več kot 14 dnevi |
| `errors_found` | Neujemanja kontrolnih vsot; glejte `total_errors` in `uncorrectable` |
| `failed` | Preverjanje se je končalo z napako |

Nepopravljivih blokov ni mogoče popraviti, ker shramba podatkov na enem disku nima druge kopije. Prizadeti repozitorij obnovite iz najnovejše varnostne kopije ([Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)).

### Takojšnji zagon preverjanja

Po izpadu električne energije ali selitvi diska:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

Ukaz se konča, ko je preverjanje celovitosti (scrub) opravljeno, in ne izpiše rezultata. Rezultat preberite v `scrub_status`.

## Povezane strani

- [Spremljanje](/sl/docs/monitoring)
- [Repozitoriji](/sl/docs/repositories)
- [Omejitve](/sl/docs/limits)
