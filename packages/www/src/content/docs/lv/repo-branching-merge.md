---
title: "Komitu apvienošana un tīrīšana"
description: "Apvienojiet vienu atzarojumu vai komitu ar citu, nemainot palaistu repozitoriju, pēc tam savāciet nesasniedzamos komitus un pārbaudiet atsauces."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: lv
sourceHash: "825a40ffd0b50bf9"
---

# Komitu apvienošana un tīrīšana

`rdc repo merge` ienes avota komitu vai atzarojumu mērķa darba atzarojumā. Rezultātu izveido kopijā un tad ievieto mērķa vietā, tāpēc pārtraukta apvienošana sākotnējo mērķi atstāj neskartu. `rdc repo gc` un `rdc repo admin fsck` uztur kārtībā komitu krātuvi. Par komitu un zaru modeli skatiet [Zarošana kā Git](/lv/docs/repo-branching).

## Apvienošana

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Opcija | Apraksts |
|---|---|
| `--from <source>` | Avota komits vai atzarojums. Obligāts |
| `--force` | Vispirms aptur piemontētu vai palaistu mērķi, tad apvieno. Bez tā šāds mērķis tiek noraidīts |
| `--resolve <ours\|theirs>` | Trīsvirzienu apvienošana pa failiem. Abās pusēs mainītie faili patur mērķa versiju (`ours`) vai pārņem avota versiju (`theirs`) |
| `--base <guid>` | Kopīgais priekštecis trīsvirzienu apvienošanai. Pēc noklusējuma avota komita vecāks vai mērķa pašreizējais komits |

Bez `--resolve` apvienošana pārņem visu avota attēlu, tāpēc mērķis kļūst tāds pats kā avots. Ar `--resolve` tikai vienā pusē mainītie faili tiek ņemti no šīs puses, bet abās pusēs mainītajiem piemēro karodziņu. Par konfliktējošajiem ceļiem tiek paziņots:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

Konfliktu risināšana notiek veselu failu līmenī. Rindu līmeņa fragmenti un konfliktu atzīmes netiek veidoti.

## Nesasniedzamo komitu savākšana

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Komits ir sasniedzams, ja uz to pa vecāku ķēdi ved zara gals vai `HEAD`. `gc` uzskaita ierīces komitus, ko nesasniedz neviena atsauce, un dzēš tos tikai ar `--apply`. Piemontēts komits vai darba atzarojums nekad netiek savākts. Netiek savākti arī dati, kurus aizstājusi paaugstināšana (promote): `gc` šos `pre-promote-` ierakstus uzskaita atsevišķi, un vairs nevajadzīgu ierakstu izdzēš komanda `rdc repo delete <name>:pre-promote-<date>`. Daļu aiz kola vienmēr norādiet: bez tās nosaukums apzīmē pašu lietotni. Tad komanda tiek noraidīta, kamēr konfigurācijā ir šīs lietotnes atzarojums, bet citādi tā izdzēš lietotni.

## Atsauču pārbaude

```bash
rdc repo admin fsck -m server-1
```

`fsck` tikai lasa. Tā ziņo par nederīgām atsaucēm (zars vai `HEAD`, kas norāda uz ierīcē neesošu komitu) un pamestiem komitiem (komitiem, ko nesasniedz neviena atsauce). Lai izdzēstu pamestos komitus, vispirms apskatiet `rdc repo gc -m server-1` priekšskatījumu un tad pievienojiet `--apply`.

## Saistītās lapas

- [Zarošana kā Git](/lv/docs/repo-branching)
- [rdc repo diff](/lv/docs/repo-diff)
