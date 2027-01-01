---
title: "rdc repo diff"
description: "Zobrazte rozdiely medzi dvoma forknutými repozitármi na úrovni súborov v štýle git, bez pripájania a ručného prechádzania oboch stromov."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: sk
sourceHash: "32fe1604fed68367"
---

# rdc repo diff

`rdc repo diff` vypíše súbory, ktoré sa zmenili medzi dvoma príbuznými repozitármi: forkom a jeho rodičom alebo ľubovoľnými dvoma repozitármi forknutými zo spoločného predka. Príkaz iba číta. Beží na stroji a jeho náročnosť závisí od množstva zmenených údajov, nie od veľkosti repozitára, takže repozitáre s veľkosťou 1 GB a 100 GB s rovnakými úpravami trvajú rovnako dlho.

## Kedy ho použiť

- Pred zlúčením zmeny späť si pozrite, ktorých súborov sa AI agent dotkol vo forku produkcie.
- Po obnovení overte, že sa vrátila očakávaná sada súborov a nič iné sa nezmenilo.
- Preskúmajte nahromadené odchýlky dlhodobého forku.

Obe strany musia mať spoločného predka forku, takže nepríbuzné repozitáre sa porovnať nedajú.

## Spustenie porovnania

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

Pozičný odkaz je cieľ (nová strana). `--base` je stará strana a predvolene je to rodič zaznamenaný v lokálnej konfigurácii.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` znamená pridaný, `M` upravený, `D` odstránený a `R` premenovaný.

## Voľby

| Voľba | Popis |
|---|---|
| `--base <ref>` | Repozitár, voči ktorému sa porovnáva |
| `--name-only` | Jedna cesta na riadok, bez písmena stavu |
| `--stat` | Zmena bajtov a blokov pre každý súbor a súčet |
| `--content [path]` | Zjednotený diff jedného textového súboru. Pri binárnych súboroch vypíše `Binary files differ` |
| `--fast` | Vynechá overenie obsahu. Rýchlejšie, ale súbor môže byť chybne označený ako upravený |
| `-o json` | Štruktúrovaný výstup pre skripty a agentov |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## Výstup JSON

Výsledok je v poli `data` štandardnej obálky ([referencia výstupu JSON](/sk/docs/ai-agents-json-output)): počty `added`, `modified`, `deleted` a `renamed`, `total_bytes_changed` a pole `entries`. Priebeh sa vypisuje na stderr, takže stdout zostáva čistý pre `jq`.

| Pole položky | Popis |
|---|---|
| `status` | `A`, `M`, `D` alebo `R` |
| `path`, `old_path` | Cesta na cieľovej strane. `old_path` sa objaví pri premenovaní |
| `type` | `file`, `dir`, `symlink` alebo `other` |
| `old_size`, `size` | Veľkosť v bajtoch na každej strane |
| `bytes_changed`, `blocks_changed` | Množstvo zmenených údajov zaokrúhlené na celé bloky |
| `content_changed` | Či sa zmenil obsah, nielen metadáta |
| `mode_changed`, `uid_changed`, `gid_changed` | Zmeny metadát, pri hodnote true aj so starou a novou hodnotou |
| `old_target`, `new_target` | Ciele symbolických odkazov pri zmenených odkazoch |

## Obmedzenia

- Premenovanie sa rozpozná, iba keď si súbor zachová identitu. Odstránenie a opätovné vytvorenie sa zobrazí ako odstránenie a pridanie.
- `--content` spracuje iba textové súbory.
- Silne fragmentovaný súborový systém predĺži beh, aj keď sa zmenilo málo bajtov.

## Súvisiace

- [Vetvenie ako v Gite](/sk/docs/repo-branching)
- [Repozitáre](/sk/docs/repositories)
- [Git diff pre šifrované obrazy diskov](/sk/blog/git-diff-for-encrypted-disk-images)
