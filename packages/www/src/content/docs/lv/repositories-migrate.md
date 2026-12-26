---
title: "Repozitorija migrēšana"
description: "Pārceliet repozitoriju uz citu ierīci ar īsu dīkstāvi un iztīriet atlikumus pēc neizdevušām darbībām."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: lv
sourceHash: "43077971f9f377e3"
---

# Repozitorija migrēšana

`rdc repo migrate` pārceļ repozitoriju no vienas ierīces uz citu. Pirmā kopija tiek veidota, kamēr lietotne darbojas. Pēc tam lietotne apstājas, tiek pārsūtītas pa šo laiku radušās izmaiņas, un lietotne startē jaunajā ierīcē. Dīkstāvi veido lietotnes apturēšana, šī pēdējā kopēšana un startēšana jaunajā ierīcē; parasti tā ilgst no dažām sekundēm līdz dažām minūtēm.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Kā notiek migrācija

1. **Iepriekšēja kopēšana.** Dati tiek pārsūtīti, kamēr repozitorijs turpina darboties avotā.
2. **Pārslēgšana.** Repozitorijs avotā tiek apturēts, pēdējā piegājienā tiek sinhronizētas atlikušās izmaiņas, un repozitorijs tiek palaists mērķī.
3. **Maršruta maiņa.** Maršrutēšana norāda uz jauno ierīci un DNS tiek atjaunināts, ja vien nav norādīts `--skip-dns`.

Pēc noklusējuma avota attēli tiek dzēsti, tiklīdz pārcelšana ir izdevusies. Lai tos paturētu, norādiet `--keep-source`.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Opcijas

| Opcija | Apraksts |
|---|---|
| `--to <place>` | Galamērķa ierīce vai klasteris |
| `--provision <provider>` | Vispirms izveidot mērķi pie mākoņpakalpojumu sniedzēja, piemēram, `hetzner` vai `linode` |
| `--checkpoint` | Pagaidām netiek pieņemta. Mērķa ierīcē lietotne sāk no jauna no sava diska |
| `--bwlimit <limit>` | Pārsūtīšanas ātruma ierobežojums, piemēram, `12.5M`, `12Mi` vai `100Mbps` |
| `--skip-dns` | Nemainīt DNS ierakstus |
| `--keep-source` | Paturēt avota attēlus pēc sekmīgas pārcelšanas |
| `--delta-base <guid>`, `--strategy <strategy>` | Pārslēgšanas deltas paplašināta vadība. Skatiet [delta pārraidi](/lv/docs/repo-branching-delta) |

## Push vai migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Darbība | Kopēšana | Pārcelšana |
| Avots pēc tam | Nemainīts | Noņemts, ja nav `--keep-source` |
| Dīkstāve | Nav | Īsa pārslēgšana |
| DNS atjaunināšana | Nē | Jā, ja nav `--skip-dns` |
| Parasts lietojums | Rezerves kopija, testa klons | Ierīces nomaiņa |

## Atlikumu tīrīšana

Pēc repozitoriju dzēšanas vai atkopšanas no neizdevušām darbībām var palikt pamesti montēšanas direktoriji un slēdzeņu faili. Vispirms priekšskatiet tos un tad noņemiet:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Tiek noņemti tikai resursi, kuriem nav atbilstoša repozitorija attēla, un netukši montēšanas direktoriji netiek noņemti nekad. Visas opcijas skatiet lapā [Tīrīšana](/lv/docs/pruning).

## Saistītās lapas

- [Repozitoriji](/lv/docs/repositories)
- [Migrācija darbības laikā](/lv/docs/tutorial-live-migration)
- [Migrācijas ceļvedis](/lv/docs/migration)
