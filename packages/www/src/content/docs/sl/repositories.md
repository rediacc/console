---
title: "Repozitoriji"
description: "Ustvarite, priklopite, izpišite, forkajte in izbrišite šifrirane repozitorije na oddaljenih strojih."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: sl
sourceHash: "25834c9293c1dd8c"
---

# Repozitoriji

Repozitorij je šifrirana, izolirana enota na oddaljenem stroju z lastnim ključem, ki je shranjen v strankini konfiguraciji. Ko je priklopljen, zagotavlja izoliran datotečni sistem za podatke aplikacije, namenski demon Docker, ločen od gostiteljevega, in zasebno omrežno območje z lastnim naslovom za vsako storitev.

## Ustvarite repozitorij

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` in `--size` (na primer `5G` ali `50G`) sta obvezna. Ukaz ustvari vrednosti repozitorija, med njimi:

- **GUID repozitorija**: repozitorij enolično določa na stroju.
- **Ključ diska**: šifrirno geslo, ki odpre disk repozitorija in njegove varnostne kopije. Shranjen je v strankini konfiguraciji, v polju `credential`, in ni shranjen na stroju.

> **Ključ diska shranite na varnem.** Če ga izgubite, podatkov ni mogoče obnoviti.

## Priklop in odklop

Priklop je del uvedbe: `rdc repo up` dešifrira in priklopi repozitorij, nato zažene njegovo datoteko Rediaccfile. Ločenega ukaza za priklop ni.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`rdc repo down --checkpoint` pred odklopom shrani stanje izvajanja vsebnikov z oznako `rediacc.checkpoint=true`. Za zagon in ustavitev glejte [Storitve](/sl/docs/services).

## Preverite stanje in izpišite

```bash
rdc repo status my-app
rdc repo list -m server-1
```

Seznam ima stolpec `Type`:

| Vrsta | Pomen |
|---|---|
| `grand` | Repozitorij najvišje ravni |
| `fork` | Fork drugega repozitorija |
| `unknown` | CLI repozitorija ne more razvrstiti, običajno gre za ostanek prekinjene operacije |

Neznane vnose počistite z [`rdc machine prune --prune-unknown`](/sl/docs/pruning#delete-unknown-images-with---prune-unknown).

## Fork

Fork je nov, neodvisen repozitorij z lastnim GUID in lastnim omrežnim območjem. Nespremenjene podatke si deli z izvirnikom, zato je ne glede na velikost pripravljen v nekaj sekundah in zasede dodaten prostor na disku le, ko se spreminja.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag scratch --up --no-wait
```

- Fork se začne s ključem diska in podatki izvirnika, tudi s poverilnicami, shranjenimi v datotekah. Glejte [Česa Rediacc ne izolira](/sl/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Skrivnosti, dodelitve GPU in dodelitve pravic se ne kopirajo. Fork se začne brez njih. Glejte [Skrivnosti](/sl/docs/repositories-secrets).
- Z `--no-wait` se ukaz konča, ko so vsebniki zagnani. Napredek spremljajte z `rdc machine status <machine> --containers`.

Če želite forke zamrzniti, poimenovati in združevati podobno kot commit v Git, glejte [Vejanje kot v Git](/sl/docs/repo-branching).

## Popravite lastništvo

Datoteke, naložene z delovne postaje, ohranijo lastništvo lokalnega uporabnika. Predajte jih univerzalnemu uporabniku `rediacc`:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` nastavi drugega lastnika. `--root-owned` temu lastniku preda datoteke v lasti root, z `--dry-run` za predogled in `--undo` za razveljavitev. Kdaj to uporabiti, pokaže [Vodnik za selitev](/sl/docs/migration).

## Preverite in uporabite predlogo

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.tar.gz
```

`validate` preveri celovitost datotečnega sistema. `template list` pokaže razpoložljive predloge.

## Izbris

```bash
rdc repo delete my-app
```

Izbris uniči repozitorij in njegove podatke in ga ni mogoče razveljaviti. Konfiguracijski vnos forka se arhivira in ga je mogoče obnoviti z `rdc repo admin archive restore`. Pri glavnem repozitoriju `--archive-config` arhivira tudi vnos. Dodajte `--dry-run` za predogled ali `--purge-backups`, da se njegove varnostne kopije v oblaku izbrišejo po [zakasnitvi brisanja](/sl/docs/backup-restore-retention#delayed-destruction), privzeto 7 dni, namesto da bi potekle.

## Povezane strani

- [Shramba in velikost](/sl/docs/repositories-storage): spreminjanje velikosti, trim in samodejna rast
- [Omejitve virov](/sl/docs/repositories-limits): pomnilnik, CPU, V/I in nosilec v RAM
- [Skrivnosti](/sl/docs/repositories-secrets): poverilnice ob uvedbi
- [Selitev repozitorija](/sl/docs/repositories-migrate): selitev v živo in čiščenje
- [Storitve](/sl/docs/services)
