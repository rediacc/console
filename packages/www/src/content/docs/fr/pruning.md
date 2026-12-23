---
title: "Nettoyage"
description: "Supprimez les artefacts orphelins du datastore, les images de dépôts inconnues et les restes de la configuration locale pour récupérer de l'espace disque et garder un état cohérent."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: fr
sourceHash: "7c796148c7e3e6a2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Nettoyage

Le nettoyage supprime l'état qui ne correspond plus à une ressource active. Deux commandes couvrent deux périmètres, et chacune s'exécute sans l'autre. Les deux appliquent les modifications par défaut : lancez donc d'abord `--dry-run`.

| Commande | Nettoie |
|---|---|
| `rdc machine prune <machine>` | Les artefacts du datastore sur la machine, et éventuellement les images de dépôts orphelines ou inconnues |
| `rdc config prune` | Les restes dans la configuration locale : cache de certificats, archives expirées, références pendantes |

Les instantanés du magasin de chunks ne sont pas nettoyés ici. Le serveur les élague selon une [politique de rétention](/fr/docs/backup-restore-retention). Pour récupérer de l'espace dans les dépôts actifs, utilisez [`rdc repo trim`](/fr/docs/repositories-storage#reclaim-space-with-trim).

## Nettoyage d'une machine

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

L'exécution de base nettoie ce que laissent les dépôts supprimés : répertoires de montage vides, fichiers de verrou périmés, instantanés d'exécutions de sauvegarde tuées, bacs à sable VS Code orphelins, chaînes de pare-feu orphelines et entrées `authorized_keys` SSH orphelines de dépôts qui ne sont plus actifs. Certaines catégories en révèlent d'autres : une seconde exécution rattrape donc la cascade. Un datastore propre termine l'exécution à blanc par `No orphaned resources found. Datastore is clean.`

### Supprimer des images de dépôts

Deux options facultatives suppriment aussi des images de dépôts. Les deux vérifient d'abord : un dépôt monté ou en marche sur la machine est signalé et sauté, et `--force-delete-mounted` outrepasse cela.

- `--orphaned-repos` est grossière. Elle supprime toute image absente de tous les fichiers de configuration de `~/.config/rediacc/`, forks créés par d'autres outils compris.
- `--prune-unknown` est chirurgicale, et c'est le choix pour le nettoyage courant. Elle ne supprime que les images qui ne figurent dans aucune configuration et ne portent aucune marque de fork dans le miroir d'état de la machine.

### Phase 3 : `--prune-unknown` (chirurgical)

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Les dépôts créés avant l'existence du miroir d'état et non remontés depuis apparaissent comme `unknown` dans `rdc repo list -m`, quoi qu'ils soient. Examinez l'exécution à blanc avant de supprimer.

## Nettoyage de la configuration

`rdc config prune` ne travaille que sur le fichier de configuration local, sans SSH. Il nettoie trois catégories :

1. **Les entrées du cache de certificats** dont le dépôt, la machine ou le GUID ne figure plus dans la configuration.
2. **Les dépôts archivés expirés**, supprimés depuis plus de 90 jours. Les entrées plus récentes sont conservées et signalées avec les jours restants, car chacune contient la clé de disque qui ouvre les sauvegardes de son dépôt.
3. **Les références pendantes** : une machine liée à une stratégie qui n'existe plus, et des filtres de stratégie qui nomment un dépôt qui n'existe plus.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Option | Effet |
|------|--------|
| `--purge-archived` | Supprimer tous les dépôts archivés avec leur clé de disque, quel que soit le délai de grâce. Les sauvegardes de ces dépôts ne pourront plus être ouvertes. Demande confirmation, et les agents sont refusés |
| `--orphan-repos` | Supprimer les entrées de dépôts placées sur aucune machine. Leurs identifiants sont perdus pour de bon : exécutez donc d'abord `rdc config reconcile` |
| `--gone-machine-repos` | Archiver les entrées placées sur une machine qui n'est plus dans la configuration. Sélectionne uniquement cette catégorie |

Les ressources actives, les identifiants, le bloc de compte et les hôtes connus ne sont jamais touchés.

## Migration : rattrapage du miroir d'état

Le miroir derrière `--prune-unknown` est écrit au moment du fork et à chaque enregistrement de l'état d'un dépôt : un dépôt ancien jamais remonté n'en a donc pas. Le rattrapage est une tâche d'opérateur sur la machine : `sudo renet repository backfill-state-mirror --mark-as-fork <guid>,...`.

## Sécurité

- **Plusieurs configurations.** `--orphaned-repos` lit tous les fichiers de configuration : un dépôt dans `production.json` survit donc à un nettoyage lancé avec `staging.json`. Une configuration périmée perd cette protection.
- **Entrées archivées.** Un dépôt supprimé avec `--archive-config` peut être restauré avec `rdc repo admin archive restore <guid>` pendant 90 jours, la durée de conservation de ses sauvegardes. Ensuite, les deux commandes de nettoyage suppriment l'entrée.
- **Délai de grâce des images.** `rdc machine prune --orphaned-repos` laisse l'image d'un dépôt archivé sur la machine pendant 7 jours. `--grace-days` l'emporte sur `defaults.pruneGraceDays`, qui l'emporte sur 7. Définissez la valeur par défaut avec `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Cela ne raccourcit pas les 90 jours.

## Voir aussi

- [Rétention et stockage](/fr/docs/backup-restore-retention)
- [Dépôts](/fr/docs/repositories)
- [Téléchargement de sauvegarde](/fr/docs/backup-download)
