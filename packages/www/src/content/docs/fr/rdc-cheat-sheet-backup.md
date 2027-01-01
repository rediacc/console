---
title: Aide-mémoire des sauvegardes
description: "Référence rapide des commandes rdc de sauvegarde, de restauration, de rétention, de planification et de migration."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: fr
sourceHash: "5b16280c66b92352"
sourceCommit: "bbb25e931145d48e56ff90f5c1510e65aa8847a5"
---

# Aide-mémoire des sauvegardes

Commandes pour les instantanés, les restaurations, la rétention, les planifications et le déplacement de dépôts entre machines. Les instantanés vont vers le magasin de chunks, qui exige un serveur de compte et un dépôt sous licence. Lancez n'importe quelle commande avec `--help` pour voir toutes les options. Les commandes générales figurent dans l'[aide-mémoire de la CLI RDC](/fr/docs/rdc-cheat-sheet).

## Instantanés et restauration

| Commande | Description |
|---------|-------------|
| `rdc backup snapshot <repo>` | Envoyer un instantané : d'abord l'inventaire complet, puis les données modifiées |
| `rdc backup snapshot <repo> --dry-run` | Indiquer ce qui serait envoyé |
| `rdc backup manifests <repo> -o json` | Lister les instantanés stockés avec leur dépôt et leur machine |
| `rdc backup browse <repo>` | Lister les fichiers que contient un dépôt |
| `rdc backup verify <repo>` | Vérifier la sauvegarde par rapport au magasin de chunks |
| `rdc backup usage` | Octets stockés par rapport au quota |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Restaurer un instantané sous un nouveau nom et le démarrer |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Supprimer un instantané ; la prochaine collecte des déchets libère ses données |

## Rétention

| Commande | Description |
|---------|-------------|
| `rdc backup retention <repo>` | Afficher la politique appliquée à la lignée d'un dépôt |
| `rdc backup retention preview <repo>` | Afficher ce que le prochain passage supprimerait |
| `rdc backup retention set <repo> --keep-daily 7` | Déclarer une politique ; `--stream <id>` la limite à un flux |
| `rdc backup retention clear <repo>` | Supprimer la politique : tous les instantanés sont alors conservés |

## Stratégies et planifications

Une stratégie lie une destination, une planification et un mode. `backup schedule` déploie les stratégies liées sur une machine sous forme de minuteurs.

| Commande | Description |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Créer ou mettre à jour une stratégie |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Inspecter ou supprimer des stratégies |
| `rdc backup schedule -m <machine>` | Déployer les stratégies ; `--dry-run` prévisualise les minuteurs |
| `rdc backup run [<name>] -m <machine>` | Lancer les stratégies maintenant |
| `rdc backup status [<name>] -m <machine>` | État des minuteurs, résultats récents et dépôts dont la sauvegarde s'est arrêtée |
| `rdc backup cancel [<name>] -m <machine>` | Annuler les sauvegardes en cours |

## Déplacer des dépôts entre machines

| Commande | Description |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Copier vers une autre machine comme artefact de sauvegarde |
| `rdc repo pull <repo>@<machine> --from <machine>` | Récupérer depuis une autre machine ; `--up` le démarre |
| `rdc repo migrate <repo> --to <machine>` | Déplacer un dépôt et mettre à jour le DNS |
| `--checkpoint` | Non accepté dans cette version. L'application démarre à partir de son disque |
| `--provision <provider>` | Créer la destination chez un fournisseur cloud |
| `--bwlimit <limit>` | Limiter la bande passante du transfert, comme `10M` |
| `--skip-dns` | Avec migrate : laisser le DNS inchangé |

Une copie envoyée est un artefact de sauvegarde. Démarrez-la avec `rdc backup restore`.

## Voir aussi

- [Sauvegarde et restauration](/fr/docs/backup-restore)
- [Destinations de sauvegarde](/fr/docs/backup-destinations)
- [Aide-mémoire de la CLI RDC](/fr/docs/rdc-cheat-sheet)
