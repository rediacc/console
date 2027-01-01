---
title: "rdc repo diff"
description: "Pokažite razlike po datotekah, v slogu git, med dvema forkanima repozitorijema, ne da bi ju priklapljali ali ročno pregledovali obe drevesi."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: sl
sourceHash: "32fe1604fed68367"
---

# rdc repo diff

`rdc repo diff` izpiše datoteke, ki so se spremenile med dvema sorodnima repozitorijema: forkom in njegovim izvirnikom ali med katerima koli repozitorijema, forkanima iz skupnega prednika. Ukaz samo bere. Teče na stroju, čas izvajanja pa je odvisen od količine spremenjenih podatkov in ne od velikosti repozitorija, zato primerjava pri 1 GB in 100 GB velikem repozitoriju z enakimi spremembami traja enako dolgo.

## Kdaj ga uporabiti

- Preglejte, katerih datotek se je agent UI dotaknil v forku produkcije, preden spremembo združite nazaj.
- Po obnovitvi potrdite, da se je vrnil pričakovani nabor datotek in da ni drugih odstopanj.
- Preglejte nabrane razlike dolgotrajnega forka.

Obe strani morata imeti skupnega prednika forka, zato nepovezanih repozitorijev ni mogoče primerjati.

## Zaženite primerjavo

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

Pozicijski sklic je cilj (nova stran). `--base` je stara stran in je privzeto izvirnik, zapisan v lokalni konfiguraciji.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` pomeni dodano, `M` spremenjeno, `D` izbrisano in `R` preimenovano.

## Možnosti

| Možnost | Opis |
|---|---|
| `--base <ref>` | Repozitorij, s katerim se primerja |
| `--name-only` | Ena pot na vrstico, brez črke stanja |
| `--stat` | Sprememba bajtov in blokov po datotekah, s seštevkom |
| `--content [path]` | Poenoten prikaz razlik ene besedilne datoteke. Binarne datoteke javijo `Binary files differ` |
| `--fast` | Preskoči potrditev po vsebini. Hitreje, vendar se lahko datoteka napačno navede kot spremenjena |
| `-o json` | Strukturiran izhod za skripte in agente |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## Izhod JSON

Rezultat je v `data` standardne ovojnice ([referenca izhoda JSON](/sl/docs/ai-agents-json-output)): števci `added`, `modified`, `deleted` in `renamed`, `total_bytes_changed` in polje `entries`. Napredek gre na stderr, zato stdout ostane čist za `jq`.

| Polje vnosa | Opis |
|---|---|
| `status` | `A`, `M`, `D` ali `R` |
| `path`, `old_path` | Pot na ciljni strani. `old_path` se pojavi pri preimenovanjih |
| `type` | `file`, `dir`, `symlink` ali `other` |
| `old_size`, `size` | Velikost v bajtih na vsaki strani |
| `bytes_changed`, `blocks_changed` | Količina spremenjenih podatkov, zaokrožena navzgor na cele bloke |
| `content_changed` | Ali se je spremenila vsebina in ne le metapodatki |
| `mode_changed`, `uid_changed`, `gid_changed` | Spremembe metapodatkov, ob vrednosti true s staro in novo vrednostjo |
| `old_target`, `new_target` | Cilja simbolične povezave, pri spremenjenih povezavah |

## Omejitve

- Preimenovanje se zazna samo, kadar datoteka ohrani svojo identiteto. Izbris in ponovna ustvaritev se pokažeta kot izbris in dodajanje.
- `--content` obravnava samo besedilne datoteke.
- Močno fragmentiran datotečni sistem podaljša izvajanje, tudi če se je spremenilo malo bajtov.

## Povezane strani

- [Vejanje kot v Git](/sl/docs/repo-branching)
- [Repozitoriji](/sl/docs/repositories)
- [Git diff za šifrirane slike diska](/sl/blog/git-diff-for-encrypted-disk-images)
