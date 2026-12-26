---
title: "rdc repo diff"
description: "Parādiet git stila atšķirības failu līmenī starp diviem atzarotiem repozitorijiem, nepiemontējot un nepārstaigājot abus kokus ar roku."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: lv
sourceHash: "32fe1604fed68367"
---

# rdc repo diff

`rdc repo diff` uzskaita failus, kas mainījušies starp diviem saistītiem repozitorijiem: atzarojumu un tā sākotnējo repozitoriju vai jebkuriem diviem repozitorijiem, kas atzaroti no kopīga priekšteča. Komanda tikai lasa. Tā darbojas ierīcē, un tās izmaksas ir atkarīgas no mainīto datu apjoma, nevis repozitorija izmēra, tāpēc 1 GB un 100 GB repozitorijs ar vienādām izmaiņām aizņem tikpat daudz laika.

## Kad to izmantot

- Lai redzētu, kurus failus MI aģents aizticis produkcijas vides atzarojumā, pirms apvienojat izmaiņu atpakaļ.
- Lai pēc atjaunošanas pārliecinātos, ka atgriezies gaidītais failu kopums un nekas cits nav mainījies.
- Lai pārbaudītu uzkrātās atšķirības ilgi lietotā atzarojumā.

Abām pusēm jābūt kopīgam atzarošanas priekštecim, tāpēc nesaistītus repozitorijus salīdzināt nevar.

## Salīdzināšana

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

Pozicionālā atsauce ir mērķis (jaunā puse). `--base` ir vecā puse, un pēc noklusējuma tā ir lokālajā konfigurācijā ierakstītais sākotnējais repozitorijs.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` nozīmē pievienots, `M` mainīts, `D` dzēsts un `R` pārdēvēts.

## Opcijas

| Opcija | Apraksts |
|---|---|
| `--base <ref>` | Repozitorijs, ar ko salīdzināt |
| `--name-only` | Viens ceļš rindā, bez statusa burta |
| `--stat` | Baitu un bloku izmaiņas katram failam ar kopsummu |
| `--content [path]` | Viena teksta faila atšķirības vienotajā (unified diff) formātā. Binārajiem failiem raksta `Binary files differ` |
| `--fast` | Izlaist satura apstiprināšanu. Ātrāk, bet fails var tikt kļūdaini uzrādīts kā mainīts |
| `-o json` | Strukturēta izvade skriptiem un aģentiem |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## JSON izvade

Rezultāts ir standarta apvalka laukā `data` ([JSON izvades uzziņa](/lv/docs/ai-agents-json-output)): skaiti `added`, `modified`, `deleted` un `renamed`, `total_bytes_changed` un masīvs `entries`. Norise tiek rakstīta stderr, tāpēc stdout paliek tīrs un to var nodot `jq`.

| Ieraksta lauks | Apraksts |
|---|---|
| `status` | `A`, `M`, `D` vai `R` |
| `path`, `old_path` | Ceļš mērķa pusē. `old_path` parādās pārdēvējot |
| `type` | `file`, `dir`, `symlink` vai `other` |
| `old_size`, `size` | Izmērs baitos katrā pusē |
| `bytes_changed`, `blocks_changed` | Mainīto datu apjoms, noapaļots uz augšu līdz veseliem blokiem |
| `content_changed` | Vai mainījies saturs, nevis tikai metadati |
| `mode_changed`, `uid_changed`, `gid_changed` | Metadatu izmaiņas; ja vērtība ir patiesa, blakus ir vecā un jaunā vērtība |
| `old_target`, `new_target` | Simbolisko saišu mērķi, ja saite mainīta |

## Ierobežojumi

- Pārdēvēšanu konstatē tikai tad, ja tas pats fails saglabā savu identitāti. Dzēšana un izveide no jauna tiek parādīta kā dzēšana un pievienošana.
- `--content` darbojas tikai ar teksta failiem.
- Stipri fragmentēta failu sistēma paildzina izpildi pat tad, ja mainīts maz baitu.

## Saistītās lapas

- [Zarošana kā Git](/lv/docs/repo-branching)
- [Repozitoriji](/lv/docs/repositories)
- [Git diff šifrētiem diska attēliem](/lv/blog/git-diff-for-encrypted-disk-images)
