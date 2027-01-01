---
title: "Instantanés de sauvegarde"
description: "Comment fonctionnent les instantanés du stockage de chunks, ce qu'ils coûtent par rapport au quota et ce qu'ils ne promettent pas."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: fr
sourceHash: "0d7c86a79b40bf93"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Instantanés de sauvegarde

Un instantané est une copie complète et chiffrée d'un dépôt à un instant donné. Les données que le magasin de sauvegardes détient déjà ne sont jamais envoyées deux fois. Les propriétés ci-dessous en découlent.

## Propriétés

- **Seules les modifications coûtent.** La première exécution envoie toutes les données écrites. Les suivantes n'envoient que les données modifiées que le magasin ne détient pas déjà.
- **Les données identiques ne sont stockées qu'une fois.** Les instantanés partagent leurs données inchangées, tout comme un dépôt et ses [forks](/fr/docs/tutorial-forking).
- **Les restaurations ne ralentissent pas avec l'âge.** Chaque instantané se restaure directement, sans rejouer une chaîne d'incréments. L'espace jamais écrit reste vide : une restauration n'occupe que le disque dont les données ont besoin.
- **Chaque instantané est autonome.** Aucune sauvegarde complète n'est à conserver, et aucun incrément défectueux n'invalide les suivants.
- **La vérification contrôle chaque élément stocké par rapport à sa somme de contrôle.** Voir [Vérification et réparation](/fr/docs/backup-restore-verify).
- **Une exécution interrompue reprend.** Les données déjà arrivées ne sont pas renvoyées.

## Commandes

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Option | Effet |
|--------|--------|
| `--dry-run` | Planification seule. Exige tout de même la licence et un serveur de compte |
| `--cold` | Arrêter les conteneurs autour du gel. Voir [Instantanés à froid](/fr/docs/backup-restore-cold). Non combinable avec `--dry-run` |
| `--reseed` | Se méfier de l'ancre locale et envoyer l'inventaire complet. Refacture le quota |
| `--accept-identity-change` | Prendre l'image comme nouvelle référence après un changement de l'identité de chiffrement du dépôt ou une réduction du dépôt. Une exécution planifiée ne le porte jamais |
| `--bwlimit <rate>` | Plafond d'envoi, illimité par défaut |
| `--read-bwlimit <rate>` | Plafond de lecture de l'image sur le disque (`50M` par défaut, `0` = illimité) |
| `--parallelism <n>` | Chunks envoyés simultanément (4 par défaut) |
| `--hash-parallelism <n>` | Workers de hachage (1 par défaut, `0` = un par CPU, jusqu'à 16) |
| `--cpu-limit <percent>` | Plafond de CPU, 1 à 100 (50 par défaut) |

## Coût

Le quota compte les octets physiques uniques stockés après déduplication : trente instantanés d'un dépôt qui change lentement coûtent donc presque comme un seul. `rdc backup usage` affiche les octets stockés par rapport au quota. Les quotas des forfaits figurent sur la [page des tarifs](/fr/pricing). Une machine sous licence gratuite n'a pas de sauvegarde hébergée, et les commandes de sauvegarde la refusent avec un message de mise à niveau.

## Ce qu'un instantané ne promet pas

- **Un dépôt à la fois.** Deux dépôts dépendants ne sont pas capturés comme une paire coordonnée.
- **Pas une réplication continue.** Les écritures postérieures au dernier instantané peuvent être perdues.
- **Pas un WORM certifié.** Les cellules sont écrites en création seule, l'autorisation d'une machine ne peut pas supprimer, et la suppression a lieu côté serveur selon la rétention. Cela empêche une machine compromise de détruire ses sauvegardes, mais ce n'est pas une certification de conformité.

## Voir aussi

- [Sauvegarde et restauration](/fr/docs/backup-restore)
- [Destinations de sauvegarde](/fr/docs/backup-destinations)
- [Rétention et stockage](/fr/docs/backup-restore-retention)
