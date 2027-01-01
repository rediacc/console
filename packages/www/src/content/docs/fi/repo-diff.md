---
title: "rdc repo diff"
description: "Näytä git-tyylinen tiedostotason ero kahden haarautetun säilön välillä liittämättä tai käymättä molempia puita läpi käsin."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: fi
sourceHash: "32fe1604fed68367"
---

# rdc repo diff

`rdc repo diff` luettelee tiedostot, jotka ovat muuttuneet kahden toisiinsa liittyvän säilön välillä: haarauman ja sen emon tai minkä tahansa kahden samasta esi-isästä haarautetun säilön. Komento vain lukee. Se ajetaan koneella, ja sen kesto riippuu muuttuneen datan määrästä eikä säilön koosta, joten 1 Gt:n ja 100 Gt:n säilön vertailu kestää saman ajan, kun muutokset ovat samat.

## Milloin sitä käytetään

- Katso, mitä tiedostoja tekoälyagentti muutti tuotannon haaraumassa, ennen kuin yhdistät muutoksen takaisin.
- Varmista palautuksen jälkeen, että odotettu tiedostojoukko palasi eikä mikään muu ole muuttunut.
- Tarkastele, kuinka paljon pitkäikäinen haarauma on ajan mittaan eriytynyt.

Molemmilla puolilla on oltava yhteinen haaraumaesi-isä, joten toisiinsa liittymättömiä säilöjä ei voi verrata.

## Aja vertailu

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

Sijaintiargumentti on kohde (uusi puoli). `--base` on vanha puoli, ja sen oletus on paikalliseen konfiguraatioon tallennettu emo.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` tarkoittaa lisättyä, `M` muutettua, `D` poistettua ja `R` uudelleennimettyä.

## Valitsimet

| Valitsin | Kuvaus |
|---|---|
| `--base <ref>` | Säilö, johon verrataan |
| `--name-only` | Yksi polku riviä kohden, ilman tilakirjainta |
| `--stat` | Tavu- ja lohkomuutos tiedostoittain sekä yhteissumma |
| `--content [path]` | Yhden tekstitiedoston yhtenäistetty diff. Binääritiedostoista ilmoitetaan `Binary files differ` |
| `--fast` | Ohita sisällön varmistus. Nopeampi, mutta tiedosto voidaan ilmoittaa muutetuksi turhaan |
| `-o json` | Rakenteinen tuloste skripteille ja agenteille |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## JSON-tuloste

Tulos on vakiokuoren kentässä `data` ([JSON-tulosteen viite](/fi/docs/ai-agents-json-output)): lukumäärät `added`, `modified`, `deleted` ja `renamed`, `total_bytes_changed` sekä taulukko `entries`. Eteneminen tulostetaan stderriin, joten stdout pysyy puhtaana `jq`:ta varten.

| Merkinnän kenttä | Kuvaus |
|---|---|
| `status` | `A`, `M`, `D` tai `R` |
| `path`, `old_path` | Polku kohdepuolella. `old_path` näkyy uudelleennimeämisissä |
| `type` | `file`, `dir`, `symlink` tai `other` |
| `old_size`, `size` | Koko tavuina kummallakin puolella |
| `bytes_changed`, `blocks_changed` | Muuttuneen datan määrä, pyöristettynä ylöspäin kokonaisiin lohkoihin |
| `content_changed` | Muuttuiko sisältö, ei pelkkä metadata |
| `mode_changed`, `uid_changed`, `gid_changed` | Metadatan muutokset; kun arvo on tosi, mukana ovat vanha ja uusi arvo |
| `old_target`, `new_target` | Symbolisten linkkien kohteet muuttuneille linkeille |

## Rajoitukset

- Uudelleennimeäminen havaitaan vain, kun sama tiedosto säilyttää identiteettinsä. Poisto ja uudelleenluonti näkyvät poistona ja lisäyksenä.
- `--content` käsittelee vain tekstitiedostoja.
- Voimakkaasti pirstaloitunut tiedostojärjestelmä pidentää ajoa, vaikka muuttuneita tavuja olisi vähän.

## Aiheeseen liittyvää

- [Gitin kaltainen haarautuminen](/fi/docs/repo-branching)
- [Säilöt](/fi/docs/repositories)
- [Git-diff salatuille levykuville](/fi/blog/git-diff-for-encrypted-disk-images)
