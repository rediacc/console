---
title: "rdc repo diff"
description: "Toon een diff per bestand, in git-stijl, tussen twee geforkte repository's zonder beide mappenbomen aan te koppelen of met de hand te doorlopen."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: nl
sourceHash: "32fe1604fed68367"
---

# rdc repo diff

`rdc repo diff` toont de bestanden die tussen twee verwante repository's zijn gewijzigd: een fork en de bovenliggende repository, of twee willekeurige repository's die van een gemeenschappelijke voorouder zijn geforkt. De opdracht leest alleen. Ze draait op de machine, en de kosten hangen af van de hoeveelheid gewijzigde gegevens en niet van de grootte van de repository, dus een repository van 1 GB en een van 100 GB met dezelfde wijzigingen kosten evenveel tijd.

## Wanneer u het gebruikt

- Bekijken welke bestanden een AI-agent in een fork van productie heeft aangeraakt, voordat u de wijziging weer met productie samenvoegt.
- Na een herstel controleren of de verwachte set bestanden is teruggekomen en er verder niets is veranderd.
- De opgebouwde afwijking van een langlevende fork bekijken.

Beide repository's moeten via forks een gemeenschappelijke voorouder hebben, dus niet-verwante repository's kunnen niet worden vergeleken.

## Een diff uitvoeren

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

De positionele verwijzing is het doel (de nieuwe kant). `--base` is de oude kant en is standaard de bovenliggende repository die in de lokale configuratie is vastgelegd.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` is toegevoegd, `M` gewijzigd, `D` verwijderd en `R` hernoemd.

## Opties

| Optie | Beschrijving |
|---|---|
| `--base <ref>` | Repository om mee te vergelijken |
| `--name-only` | Eén pad per regel, zonder statusletter |
| `--stat` | Wijziging in bytes en blokken per bestand, met een totaal |
| `--content [path]` | Unified diff van één tekstbestand. Binaire bestanden melden `Binary files differ` |
| `--fast` | De controle van de inhoud overslaan. Sneller, maar een bestand kan ten onrechte als gewijzigd worden gemeld |
| `-o json` | Gestructureerde uitvoer voor scripts en agents |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## JSON-uitvoer

Het resultaat staat in `data` van de standaardenvelop ([Referentie voor JSON-uitvoer](/nl/docs/ai-agents-json-output)): de aantallen `added`, `modified`, `deleted` en `renamed`, `total_bytes_changed` en een array `entries`. De voortgang gaat naar stderr, zodat stdout schoon blijft voor `jq`.

| Veld van een item | Beschrijving |
|---|---|
| `status` | `A`, `M`, `D` of `R` |
| `path`, `old_path` | Pad aan de doelkant. `old_path` verschijnt bij hernoemingen |
| `type` | `file`, `dir`, `symlink` of `other` |
| `old_size`, `size` | Grootte in bytes aan elke kant |
| `bytes_changed`, `blocks_changed` | Hoeveelheid gewijzigde gegevens, naar boven afgerond op hele blokken |
| `content_changed` | Of de inhoud is gewijzigd, niet alleen de metadata |
| `mode_changed`, `uid_changed`, `gid_changed` | Wijzigingen in metadata; bij true staan de oude en de nieuwe waarde erbij |
| `old_target`, `new_target` | Doelen van symlinks, bij gewijzigde symlinks |

## Beperkingen

- Een hernoeming wordt alleen herkend als hetzelfde bestand zijn identiteit behoudt. Verwijderen en opnieuw aanmaken verschijnt als een verwijdering plus een toevoeging.
- `--content` werkt alleen met tekstbestanden.
- Een sterk gefragmenteerd bestandssysteem maakt de uitvoering langer, ook als er weinig bytes zijn gewijzigd.

## Gerelateerd

- [Branchen zoals in Git](/nl/docs/repo-branching)
- [Repository's](/nl/docs/repositories)
- [Git diff voor versleutelde schijfimages](/nl/blog/git-diff-for-encrypted-disk-images)
