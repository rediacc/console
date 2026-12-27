---
title: Aide-mémoire de la CLI RDC
description: "Référence rapide des commandes rdc utilisées à chaque déploiement. Ajoutez --help à n'importe quelle commande pour l'ensemble complet des options."
category: Guides
tags:
  - cli
subcategory: cli-tools
order: 3
cardGrid: true
language: fr
sourceHash: "680d4ae26532d270"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Aide-mémoire de la CLI RDC

Les commandes qui reviennent à chaque déploiement, regroupées par tâche. Un dépôt est désigné par une référence : `name`, `name:tag` pour un fork, éventuellement `name@machine`. Les commandes de sauvegarde et de migration figurent dans l'[aide-mémoire des sauvegardes](/fr/docs/rdc-cheat-sheet-backup). Lancez n'importe quelle commande avec `--help` pour voir toutes les options.

## Cycle de vie d'un dépôt

| Commande | Description |
|---------|-------------|
| `rdc repo create <repo> -m <machine> --size <size>` | Créer un dépôt |
| `rdc repo up <repo>` | Monter et déployer un dépôt |
| `rdc repo down <repo>` | Arrêter un dépôt ; `--unmount` le verrouille aussi |
| `rdc repo list [-m <machine>]` | Lister les dépôts |
| `rdc repo fork <repo> --tag <tag>` | Fork quasi instantané qui partage les données inchangées ; `--up` le démarre |
| `rdc repo promote <repo>:<tag>` | Promouvoir un fork validé en production |
| `rdc repo resize <repo> --size <size>` | Redimensionner un dépôt arrêté ; `repo expand` agrandit un dépôt en marche |
| `rdc repo delete <repo>` | Supprimer un dépôt. Le disque d'une application est conservé au moins 7 jours |
| `rdc repo undelete <repo>` | Rétablir une application supprimée |

## Listes exactes de fichiers pour les sauvegardes

`rdc backup browse --at` affiche les fichiers d'un instantané stocké. Pour un dépôt qui ne démarre pas de lui-même au démarrage de la machine, cette liste est lue à partir des fichiers actuels et peut différer un peu de l'instantané. Les fichiers restaurés sont corrects dans les deux cas. Le parcours exact rend la liste exacte. Il est désactivé par défaut et nécessite cryptsetup 2.7 ou plus récent sur le serveur.

| Commande | Description |
|---------|-------------|
| `rdc repo exact-browse enable <repo>` | L'activer ; commence au prochain montage. `--yes` passe la question |
| `rdc repo exact-browse disable <repo>` | Le désactiver et retirer la clé immédiatement ; `-m <machine>` au lieu d'un dépôt couvre tout le serveur |
| `rdc repo exact-browse status <repo>` | Afficher le paramètre ; `keyActive` indique si la clé est en mémoire |

Tant que le dépôt est monté, une seconde copie de sa clé de chiffrement reste dans la mémoire du noyau. Les programmes ne peuvent pas la lire, et elle n'est jamais écrite sur le disque. Root sur le serveur peut s'en servir pour ouvrir d'autres copies du dépôt. Mieux vaut laisser cette option désactivée sur un serveur dont le noyau fonctionne avec `lockdown=confidentiality` : là, elle donne à root un pouvoir que root n'a pas autrement.

Après `disable`, `status` doit afficher `keyActive` à `no`. Sur le serveur, `sudo keyctl search @u logon rediacc:vk:<guid>` ne trouve alors aucune clé.

## Secrets par dépôt

Identifiants de déploiement en écriture seule. `get` renvoie une empreinte, jamais la valeur. Les forks n'héritent d'aucun secret : définissez-les donc explicitement sur le fork. Voir [Dépôts](/fr/docs/repositories-secrets).

| Commande | Description |
|---------|-------------|
| `rdc repo secret set <repo> --key <KEY> --value - --current ""` | Créer un secret, avec la valeur lue sur l'entrée standard ; `--mode env\|file` choisit le mode de livraison |
| `rdc repo secret unset <repo> --key <KEY> --current -` | Retirer un secret, avec sa valeur lue sur l'entrée standard comme preuve ; définir ensuite le nouveau. `--rotate-secret` saute la vérification et est audité |
| `rdc repo secret list <repo>` | Noms et modes de livraison |
| `rdc repo secret get <repo> --key <KEY>` | Empreinte et mode |
| `rdc repo secret unset <repo> --key <KEY> --current -` | Supprimer un secret |

## Machines

| Commande | Description |
|---------|-------------|
| `rdc machine add <machine> --ip <host> --user <user>` | Enregistrer une machine |
| `rdc machine setup <machine>` | Provisionner une machine |
| `rdc machine status <machine>` | État complet ; ajoutez `--system`, `--containers`, `--repositories`, `--services`, `--network` ou `--block-devices` pour restreindre |
| `rdc machine prune <machine>` | Supprimer les ressources orphelines ; `--dry-run` prévisualise |
| `rdc machine deprovision <machine>` | Détruire une machine provisionnée dans le cloud |

## Terminal, conteneurs et synchronisation

| Commande | Description |
|---------|-------------|
| `rdc term connect <machine\|repo>` | Shell sur une machine, ou dans un dépôt |
| `rdc term connect <repo> -c "<command>"` | Exécuter une commande puis quitter |
| `rdc repo sync upload <repo> --local <paths...>` | Envoyer des fichiers ou des répertoires |
| `rdc repo sync download <repo> --local <dir>` | Télécharger un répertoire |
| `rdc repo logs <repo> -c <container> --follow` | Suivre les journaux d'un conteneur |
| `rdc repo exec <repo> -c <container> -- <command>` | Exécuter une commande dans un conteneur ; `-i` pour un shell |
| `rdc repo tunnel <repo> -c <container> --port <port>` | Rediriger un port de conteneur |
| `rdc vscode connect <repo>` | Session SSH distante ; `--browser` sert l'éditeur dans un navigateur |

## Configuration

| Commande | Description |
|---------|-------------|
| `rdc config init <name>` | Créer une configuration nommée |
| `rdc config list` | Lister les configurations ; `show` et `current` inspectent |
| `rdc --config <name> <command>` | Exécuter avec une configuration nommée |
| `rdc doctor` | Vérifier la chaîne d'outils et la configuration |

## Retours

| Commande | Description |
|---------|-------------|
| `rdc feedback report --last` | Prévisualiser un rapport de la dernière commande en échec ; `--yes` l'envoie |
| `rdc feedback list` | Suivre les rapports |

## Voir aussi

- [Aide-mémoire des sauvegardes](/fr/docs/rdc-cheat-sheet-backup)
- [Référence de la CLI](/fr/docs/cli-application)
- [Outils](/fr/docs/tools)
- [Dépannage](/fr/docs/troubleshooting)
