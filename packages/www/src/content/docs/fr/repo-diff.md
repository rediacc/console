---
title: "rdc repo diff"
description: "Affichez un diff au niveau des fichiers, à la manière de git, entre deux dépôts forkés en copie sur écriture, sans monter ni parcourir à la main les deux arborescences."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: fr
sourceHash: "e9e14218b4e35ca9"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# rdc repo diff

`rdc repo diff` liste les fichiers qui ont changé entre deux dépôts liés : un fork et son parent, ou deux dépôts quelconques qui partagent un ancêtre en copie sur écriture. La commande est en lecture seule. Elle s'exécute sur la machine, et son coût suit le nombre de blocs modifiés plutôt que la taille du dépôt : un dépôt de 1 Go et un de 100 Go avec les mêmes modifications prennent donc le même temps.

## Quand l'utiliser

- Voir quels fichiers un agent IA a touchés dans un fork de la production avant de fusionner la modification.
- Après une restauration, confirmer que l'ensemble de fichiers attendu est revenu et que rien d'autre n'a dérivé.
- Inspecter la divergence accumulée d'un fork de longue durée.

Les deux côtés doivent partager un ancêtre en copie sur écriture : des dépôts sans lien ne peuvent donc pas être comparés.

## Lancer un diff

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

La référence positionnelle est la cible (le côté nouveau). `--base` est le côté ancien et vaut par défaut le parent enregistré dans la configuration locale.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` est ajouté, `M` modifié, `D` supprimé et `R` renommé.

## Options

| Option | Description |
|---|---|
| `--base <ref>` | Dépôt avec lequel comparer |
| `--name-only` | Un chemin par ligne, sans lettre d'état |
| `--stat` | Modification en octets et en blocs par fichier, avec un total |
| `--content [path]` | Diff unifié d'un fichier texte. Les fichiers binaires affichent `Binary files differ` |
| `--fast` | Sauter la confirmation du contenu. Plus rapide, mais un fichier peut être signalé à tort comme modifié |
| `-o json` | Sortie structurée pour les scripts et les agents |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## Sortie JSON

Le résultat se trouve dans `data` de l'enveloppe standard ([Référence de la sortie JSON](/fr/docs/ai-agents-json-output)) : les compteurs `added`, `modified`, `deleted` et `renamed`, `total_bytes_changed`, et un tableau `entries`. La progression va sur stderr : stdout reste donc propre pour `jq`.

| Champ d'entrée | Description |
|---|---|
| `status` | `A`, `M`, `D` ou `R` |
| `path`, `old_path` | Chemin du côté cible. `old_path` apparaît pour les renommages |
| `type` | `file`, `dir`, `symlink` ou `other` |
| `old_size`, `size` | Taille en octets de chaque côté |
| `bytes_changed`, `blocks_changed` | Quantité de données modifiées, arrondie aux blocs entiers |
| `content_changed` | Indique si le contenu a changé, et pas seulement les métadonnées |
| `mode_changed`, `uid_changed`, `gid_changed` | Modifications des métadonnées, avec l'ancienne et la nouvelle valeur à côté lorsque c'est vrai |
| `old_target`, `new_target` | Cibles des liens symboliques, pour les liens symboliques modifiés |

## Limites

- Un renommage n'est détecté que si le même fichier garde son identité. Supprimer puis recréer apparaît comme une suppression plus un ajout.
- `--content` ne gère que les fichiers texte.
- Un système de fichiers très fragmenté allonge l'exécution même lorsque peu d'octets ont changé.

## Voir aussi

- [Branches à la manière de Git](/fr/docs/repo-branching)
- [Dépôts](/fr/docs/repositories)
- [Git diff pour les images disque chiffrées](/fr/blog/git-diff-for-encrypted-disk-images)
