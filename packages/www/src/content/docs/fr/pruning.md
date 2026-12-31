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
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Nettoyage

Le nettoyage supprime l'état qui ne correspond plus à une ressource active. Deux commandes couvrent deux périmètres, et chacune s'exécute sans l'autre. Les deux appliquent les modifications par défaut : lancez donc d'abord `--dry-run`. Une exécution à blanc n'écrit rien, ni sur la machine ni dans la configuration.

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

- `--orphaned-repos` est grossière. Elle supprime toute image qu'aucun fichier de configuration de `~/.config/rediacc/` ne nomme, forks créés par d'autres outils compris.
- `--prune-unknown` est chirurgicale, et c'est le choix pour le nettoyage courant. Elle ne supprime que les images qui ne figurent dans aucun de ces fichiers de configuration et ne portent aucune marque de fork dans le miroir d'état de la machine.

Une image qu'une configuration nomme n'est jamais supprimée, pas plus que l'image dont descend un fork configuré. Pour retirer une telle image parente, supprimez d'abord ses forks : l'exécution les nomme. L'image d'un dépôt supprimé n'est retirée que sur la machine où il a été supprimé. Sur une autre machine, elle reste, quoi que disent `--force` ou `--grace-days`, et l'exécution indique la commande qui l'y supprime : `rdc repo admin orphan delete <guid>@<machine>`. Il en va de même quand l'entrée archivée ne dit pas où le dépôt a été supprimé. `--force` met seulement fin au délai de grâce des images archivées. Elle ne saute aucune question. Pour une configuration stockée sur le serveur de compte, la copie du serveur et le fichier local sont lus tous les deux : une modification locale pas encore envoyée compte donc aussi. Une configuration illisible fait refuser l'exécution, avec `--force` aussi, et la commande se termine avec un code non nul.

Juste avant chaque suppression, la machine et toutes les configurations sont relues. Une image montée, restaurée ou enregistrée entre-temps est sautée, et l'exécution dit pourquoi. Quand une configuration ne peut plus être lue en cours de route, l'exécution s'arrête, indique ce qu'elle a supprimé et ce qu'elle a laissé, en JSON aussi, et se termine avec 1.

Dans la console web, et via `rdc serve`, une exécution ne lit qu'une seule configuration. Elle liste les images que cette configuration a elle-même archivées et n'en supprime aucune. Lancez la commande avec `rdc` sur un ordinateur pour les supprimer.

### Supprimer les images inconnues avec `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Les dépôts créés avant l'existence du miroir d'état et non remontés depuis apparaissent comme `unknown` dans `rdc repo list -m`, quoi qu'ils soient. Examinez l'exécution à blanc avant de supprimer.

Démarrer un fork avec `rdc repo up` enregistre qu'il s'agit d'un fork, et `--prune-unknown` ne supprime jamais un fork enregistré. Seul un dépôt qu'une configuration nomme peut être démarré ainsi. Un dépôt d'origine n'est protégé que par une configuration que cet ordinateur peut lire. Lorsqu'une image de la liste appartient à une configuration d'un autre ordinateur, n'exécutez pas ici la commande sans `--dry-run` : l'exécution peut supprimer cette image.

L'exécution liste le GUID, la taille et l'âge de chaque image, ainsi que les configurations qu'elle a lues. Les configurations d'autres ordinateurs n'en font pas partie : une image que l'une d'elles utilise peut donc figurer dans la liste.

### Retirer ce que les push ont conservé

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Un push vers une autre machine conserve une copie de l'image sur les deux machines, pour que le push suivant n'envoie que la différence. `--push-bases` liste ces copies et ne retire rien d'autre. Seule une copie qui en est une à coup sûr est retirée : la machine ou une configuration garde la trace du push. Une copie que quelqu'un a ouverte comme application reste, tout comme ce dont l'exécution n'est pas sûre. Elle liste d'abord l'espace concerné et demande confirmation. Le push suivant de ces applications envoie une fois l'image entière. Une IA et une exécution dans la console web n'obtiennent que la liste. Un dépôt supprimé emporte ses copies sur les deux machines et indique celles qu'une machine a gardées. `--push-bases` les supprime plus tard.

## Nettoyage de la configuration

`rdc config prune` ne travaille que sur le fichier de configuration local, sans SSH. Il nettoie trois catégories :

1. **Les entrées du cache de certificats** dont le dépôt, la machine ou le GUID ne figure plus dans la configuration.
2. **Les dépôts archivés expirés**, supprimés depuis plus de 90 jours, lorsqu'une autre entrée de la configuration a la même clé de disque. Une entrée qui détient la seule copie d'une clé de disque reste, quel que soit son âge, et la commande la nomme. Les entrées plus récentes sont signalées avec les jours restants.
3. **Les références pendantes** : une machine liée à une stratégie qui n'existe plus, et des filtres de stratégie qui nomment un dépôt qui n'existe plus. Un dépôt de la liste `--include` d'une stratégie de sauvegarde n'en est retiré que s'il a été supprimé, ou après une question, car une application renommée perdrait sa sauvegarde. Quand son nouveau nom est certain, la liste le reprend. Le dernier nom d'une liste reste toujours, puisqu'une liste vide signifie tous les originaux.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Option | Effet |
|------|--------|
| `--purge-archived` | Supprimer tous les dépôts archivés avec leur clé de disque, quel que soit leur âge. Les sauvegardes de ces dépôts ne pourront plus être ouvertes. La commande liste chacun d'eux, marque les seules copies d'une clé et demande à une personne de saisir le nombre d'enregistrements. Les agents sont refusés |
| `--orphan-repos` | Déplacer dans l'archive les entrées de dépôts qui ne sont placées sur aucune machine. Chacune garde sa clé de disque et ses secrets de dépôt. Une IA ne le fait qu'avec l'approbation d'une personne. Exécutez d'abord `rdc config reconcile` |
| `--gone-machine-repos` | Archiver les entrées placées sur une machine qui n'est plus dans la configuration. Sélectionne uniquement cette catégorie |

Les ressources actives, les identifiants, le bloc de compte et les hôtes connus ne sont jamais touchés.

## Sécurité

- **Plusieurs configurations.** Les deux options lisent tous les fichiers de configuration de l'ordinateur : un dépôt dans `production.json` survit donc à un nettoyage lancé avec `staging.json`. Une configuration périmée perd cette protection.
- **Entrées archivées.** Un dépôt supprimé avec `--archive-config` peut être restauré avec `rdc repo admin archive restore <guid>`. Après 90 jours, les deux commandes de nettoyage suppriment l'entrée, sauf si elle détient la seule copie de sa clé de disque. Une telle entrée ne disparaît que lorsqu'une personne la supprime définitivement avec `rdc repo admin archive purge <guid>`.
- **Délai de grâce des images.** Les deux options laissent l'image d'un dépôt archivé sur la machine où il a été supprimé pendant 7 jours, sauf si `--force` est donné. `--grace-days` l'emporte sur `defaults.pruneGraceDays`, qui l'emporte sur 7. Définissez la valeur par défaut avec `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Cela ne raccourcit pas les 90 jours. Quand les horloges de l'ordinateur et de la machine diffèrent, c'est la plus en retard qui compte.
- **Machines et datastores entiers.** `rdc machine deprovision` et `rdc datastore delete` sont refusés tant qu'une image qui s'y trouve n'est pas nommée par la configuration actuelle, tant qu'une application supprimée y est encore conservée, ou quand les images ne peuvent pas être listées. `--force` n'y change rien. Une machine qui a disparu ou ne répond plus se retire de la configuration avec `rdc machine remove`, qui ne détruit rien.

## Voir aussi

- [Rétention et stockage](/fr/docs/backup-restore-retention)
- [Dépôts](/fr/docs/repositories)
- [Téléchargement de sauvegarde](/fr/docs/backup-download)
