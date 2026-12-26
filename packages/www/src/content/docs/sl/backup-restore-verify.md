---
title: "Preverjanje in popravilo varnostnih kopij"
description: "Preverite, ali se posnetki stanja obnovijo, dokažite ključ diska, popravite poškodovane kose, rešite, kar je ostalo, in preberite opozorila o napakah."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: sl
sourceHash: "c85e91efbd4a61a6"
---

# Preverjanje in popravilo varnostnih kopij

Posnetek stanja, ki se je naložil, še ni posnetek stanja, ki se obnovi. Vsak posnetek ima stanje preverjanja, spodnji pregledi pa ga spreminjajo.

| Stanje | Nastavi ga | Dokazuje |
|-------|--------|--------|
| `unverified` | Vsak nov posnetek stanja | Še nič |
| `verified` | Naključni pregled po zagonu, `--deep` ali čist prehod `--store` | Sidro ali shranjeni kosi se ujemajo s svojimi zgoščenimi vrednostmi |
| `proven` | `rdc backup check` ali `--restore-test` | Ključ diska odpre resnično vsebino |
| `failed` | Vsak pregled, ki je našel težavo | Nanj se ni mogoče zanesti |

Posnetek v stanju `failed` ostane neuspešen, dokler ne uspe pregled, ki je prebral iste podatke. Hramba poleg tega ohrani najnovejši posnetek `verified` in najnovejši posnetek `proven` vsakega toka, brisanje katerega koli od njiju pa je zavrnjeno.

## Zaženite pregled

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` na stroju znova izračuna zgoščeno vrednost vsake celice.
- `--store` strežniku naroči, naj znova izračuna zgoščeno vrednost vsakega shranjenega kosa in navede manjkajoče ali poškodovane. Preverjanje zajame repozitorij z njegovimi forki in kopijami na drugih strojih, ker si delijo kose.
- `--restore-test` obnovi posnetek sidra iz shrambe pod začasnim imenom, ga primerja in kopijo izbriše. `--restore-to <machine>` ga zažene drugje, kadar na izvoru ni dovolj prostora.
- `rdc backup check` vzame najnovejši posnetek stanja tega repozitorija z njegovega stroja, s ključem diska odpre njegov seznam datotek in obnovi eno datoteko v začasno mapo. Fork preverite kot `name:tag`. `--path <file>` izbere datoteko. Posnetek brez shranjenega seznama ni `proven`.

Prvih treh ni mogoče kombinirati. Načrtovane enote ne hranijo nobenega ključa diska, zato `check` in `--restore-test` zaženete iz CLI. Smiseln ritem je `check` vsak mesec in `--restore-test` vsako četrtletje.

## Načrtovano preverjanje

`rdc backup schedule` doda naključni pregled celic po vsakem zagonu in dnevni časovnik, ki ob vsakem zagonu v celoti preveri en repozitorij in tako po vrsti obide vse. To prilagodite v bloku `verify` strategije.

## Dokažite obnovitev na vsakem stroju

Stroj, na katerem še nikoli niste opravili celotnega kroga od varnostne kopije do obnovitve, ni varnostno kopiran.

1. Zaženite `rdc backup snapshot my-app`.
2. Potrdite ga z `rdc backup manifests my-app -o json`.
3. Zaženite `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Primerjajte kopijo, nato zaženite `rdc repo delete my-app-drill --yes`.

Delujoči repozitorij ostane nespremenjen. Starejšo ureditev varnostnega kopiranja ohranite, dokler ta preizkus ne uspe.

## Popravilo in reševanje

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` strežniku naroči, naj znova prebere vsak poškodovan objekt, ga izbriše samo, če je še vedno napačen, in celico znova naloži iz sidra na stroju. Dokler linijo repozitorija zaseda varnostno kopiranje, se ukaz ne izvede. Prizadete posnetke označi kot `failed` in se konča z neničelno kodo, če v sidru manjka kos. `--dry-run` ne spremeni nič.

`--salvage` je za posnetke, ki jih ni mogoče popraviti. Obnavlja samo pod novim imenom, slabe celice zapiše kot luknje, jih navede po obsegu bajtov in se konča z neničelno kodo ter sporočilom `restored-damaged`. Zaradi luknje v glavi šifriranja repozitorija slike ni mogoče odpreti, posamezna datoteka, ki je ne zadeva slaba celica, pa se z `--path` še vedno obnovi.

## Ključ za sezname

Seznami datotek posnetkov so zapečateni za javni ključ, ki ga CLI namesti ob uvedbi urnika. `rdc backup toc-key sync my-app --dry-run` ga preveri, `--replace` pa zamenja drugačnega. Posnetek brez seznama se še vedno obnovi v celoti.

## Opozorila o napakah

Neuspel posnetek stanja ali preverjanje oziroma tok, ki preneha poročati, pride do uporabniškega računa kot eno dnevno povzetno e-sporočilo na naročnino. Nadzirate ga z nastavitvijo Opozorila o stanju varnostnih kopij na strani Nastavitve obvestil v portalu. `rdc machine health` prikaže neuspelo preverjanje in se konča z neničelno kodo. Cilji dodajo lastna opozorila, glejte [Varnostne kopije kritične ravni](/sl/docs/backup-restore-critical).

## Povezane strani

- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)
- [Posnetki stanja za varnostne kopije](/sl/docs/backup-restore-snapshots)
