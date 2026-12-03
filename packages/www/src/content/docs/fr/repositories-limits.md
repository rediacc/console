---
title: "Limites de ressources d'un dépôt"
description: "Plafonnez la mémoire, le CPU, les E/S disque et le nombre de processus d'un dépôt, et donnez-lui un volume en RAM."
category: "Guides"
tags:
  - repositories
  - containers
subcategory: workloads
order: 4.2
language: fr
sourceHash: "80b5e823cf4a4121"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Limites de ressources d'un dépôt

Un dépôt n'a par défaut aucune limite de mémoire, de CPU ni d'E/S : un dépôt très sollicité peut donc prendre des ressources à l'hôte et à tous les autres dépôts qu'il porte. Une limite plafonne le dépôt dans son ensemble : ses conteneurs, les `up()` et `down()` de son Rediaccfile, et son volume en RAM.

## Définir des limites

```bash
rdc repo policy set my-app --memory-max 10G --cpu-max 4
rdc repo policy set my-app --io-max rbps=200M,wbps=100M
rdc repo policy get my-app
rdc repo policy set my-app --clear-limits
```

| Option | Signification |
|---|---|
| `--memory-max` | Plafond de mémoire (`10G`). Au plafond, un des conteneurs du dépôt est tué par l'OOM et rien en dehors du dépôt ne l'est |
| `--memory-high` | Seuil de limitation sous le plafond, au-delà duquel la mémoire est récupérée plus durement |
| `--cpu-max` | Plafond de CPU en cœurs (`4`, `2.5`) ou en pourcentage (`250%`) |
| `--io-max` | Plafond de disque : tout sous-ensemble de `rbps=`, `wbps=` (octets par seconde), `riops=`, `wiops=` (opérations par seconde) |
| `--pids-max` | Plafond de processus |
| `--ram-volume` | Taille du volume en RAM (voir ci-dessous) |
| `--clear-limits` | Supprimer toutes les limites et le volume en RAM |
| `--force` | Autoriser un plafond de mémoire inférieur à l'usage actuel du dépôt |

- La valeur `max` supprime une seule limite, par exemple `--memory-max max` ou `--io-max wbps=max`.
- Une modification s'applique au dépôt en marche sans redémarrage.
- Lorsque le plafond est atteint, seul le conteneur qui détient le plus gros processus est tué. Les autres conteneurs et tous les autres dépôts continuent de fonctionner.
- `rdc machine status` affiche l'usage de la mémoire par rapport au plafond, les arrêts OOM et le volume en RAM, et nomme chaque dépôt sans plafond de mémoire.

## Qui peut modifier les limites

Les conteneurs du dépôt, son Rediaccfile et ses sessions de terminal ne peuvent ni lire ni modifier ses limites. Un agent IA qui modifie les limites d'un dépôt grand a besoin de `REDIACC_ALLOW_GRAND_REPO`, comme pour une autorisation de chemin. Un fork n'a besoin de rien.

Un fork hérite des limites et du volume en RAM de son parent : un fork d'un dépôt plafonné ne s'exécute donc jamais sans plafond.

## Volume en RAM

`--ram-volume 8G` donne au dépôt un disque en RAM à `.ram` dans son montage. Les conteneurs y lient un chemin comme n'importe quel chemin du dépôt, par exemple `./.ram/data:/var/lib/data`.

Ses pages comptent dans le plafond de mémoire : le plafond doit donc rester supérieur d'au moins 1 Go à la taille du volume. `--memory-max 10G --ram-volume 8G` est accepté, et `--memory-max 8G --ram-volume 8G` est refusé.

| Événement | Ce qui est perdu |
|---|---|
| `repo down --unmount`, redémarrage planifié | Tout ce que `down()` ne sauvegarde pas |
| Plantage, coupure de courant, redémarrage imprévu | Tout depuis le dernier `down()` |
| Sauvegarde ou fork | Le volume ne fait pas partie de l'image. Le `up()` d'un fork restaure depuis la dernière sauvegarde du parent |

Tant que le volume est monté, `up()` et `down()` reçoivent `REDIACC_RAM_DIR`. Le schéma : dans `up()`, restaurez les données sauvegardées dans `$REDIACC_RAM_DIR` uniquement lorsque `$REDIACC_RAM_DIR/.restored` est absent, puis créez ce marqueur. Dans `down()`, arrêtez les services, puis copiez les données vers un répertoire de sauvegarde dans le dépôt.

## Sortie réseau d'un fork

`--egress <policy>` définit ce qu'un fork peut atteindre sur le réseau : `none`, `registry`, `open`, ou une liste d'hôtes séparés par des virgules. `--egress-shells bound|exempt` choisit si les shells de terminal et de VS Code suivent cette politique.

## Voir aussi

- [Dépôts](/fr/docs/repositories)
- [Stockage et dimensionnement](/fr/docs/repositories-storage)
- [Services](/fr/docs/services)
