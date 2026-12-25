---
title: "Zlúčenie a upratanie commitov"
description: "Zlúčenie jedného forku alebo commitu do druhého bez zásahu do ostrého repozitára, potom odstránenie nedosiahnuteľných commitov a kontrola referencií."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: sk
sourceHash: "825a40ffd0b50bf9"
---

# Zlúčenie a upratanie commitov

`rdc repo merge` prenesie zdrojový commit alebo fork do cieľového pracovného forku. Výsledok sa zostaví v kópii, ktorá potom nahradí cieľ, takže prerušené zlúčenie ponechá pôvodný cieľ neporušený. `rdc repo gc` a `rdc repo admin fsck` udržiavajú úložisko commitov v poriadku. Model commitov a vetiev opisuje [Vetvenie ako v Gite](/sk/docs/repo-branching).

## Zlúčenie

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Voľba | Popis |
|---|---|
| `--from <source>` | Zdrojový commit alebo fork. Povinné |
| `--force` | Najprv vypne pripojený alebo bežiaci cieľ a potom zlúči. Bez tejto voľby sa taký cieľ odmietne |
| `--resolve <ours\|theirs>` | Trojcestné zlúčenie po súboroch. Súbory zmenené na oboch stranách si ponechajú verziu cieľa (`ours`) alebo prevezmú verziu zdroja (`theirs`) |
| `--base <guid>` | Spoločný predok pre trojcestné zlúčenie. Predvolene rodič zdrojového commitu alebo aktuálny commit cieľa |

Bez `--resolve` zlúčenie prevezme celý zdrojový obraz, takže z cieľa sa stane zdroj. S `--resolve` sa súbory zmenené iba na jednej strane prevezmú z tejto strany a pri súboroch zmenených na oboch stranách rozhodne voľba. Konfliktné cesty sa vypíšu:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

Riešenie pracuje s celými súbormi. Nevytvára úseky na úrovni riadkov ani značky konfliktov.

## Odstránenie nedosiahnuteľných commitov

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Commit je dosiahnuteľný, keď k nemu cez reťaz rodičov vedie koniec vetvy alebo `HEAD`. `gc` vypíše commity na stroji, ku ktorým nevedie žiadna referencia, a odstráni ich iba s `--apply`. Pripojený commit ani pracovný fork sa nikdy neodstraňuje. Neodstraňujú sa ani údaje, ktoré nahradilo povýšenie (promote): `gc` tieto záznamy `pre-promote-` vypisuje osobitne a príkaz `rdc repo delete <name>:pre-promote-<date>` odstráni ten, ktorý už nie je potrebný. Časť za dvojbodkou píšte vždy: bez nej názov znamená samotnú aplikáciu. Príkaz sa potom odmietne, kým konfigurácia obsahuje fork aplikácie, a inak aplikáciu odstráni.

## Kontrola referencií

```bash
rdc repo admin fsck -m server-1
```

`fsck` iba číta. Hlási neplatné referencie (vetva alebo `HEAD`, ktoré ukazujú na commit, ktorý na stroji nie je) a osirelé commity (commity, ku ktorým nevedie žiadna referencia). Ak chcete odstrániť osirelé commity, najprv si pozrite náhľad príkazu `rdc repo gc -m server-1` a až potom pridajte `--apply`.

## Súvisiace

- [Vetvenie ako v Gite](/sk/docs/repo-branching)
- [rdc repo diff](/sk/docs/repo-diff)
