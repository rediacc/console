---
title: "Migrer un dépôt"
description: "Déplacez un dépôt vers une autre machine avec une courte interruption, et nettoyez les restes après des opérations en échec."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: fr
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
---

# Migrer un dépôt

`rdc repo migrate` déplace un dépôt d'une machine vers une autre. La première copie se fait pendant que l'application tourne. Ensuite l'application s'arrête, les changements survenus depuis suivent, et elle démarre sur la nouvelle machine. L'interruption comprend l'arrêt de l'application, cette dernière copie et le démarrage sur la nouvelle machine, généralement de quelques secondes à quelques minutes.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Comment se déroule une migration

1. **Pré-copie.** Les données sont transférées pendant que le dépôt continue de fonctionner sur la source.
2. **Bascule.** Le dépôt s'arrête sur la source, un dernier passage synchronise les modifications restantes, et le dépôt démarre sur la cible.
3. **Commutation.** Le routage pointe vers la nouvelle machine et le DNS est mis à jour, sauf si `--skip-dns` est donné.

Une application se déplace avec ses forks. Ils sont tous copiés d'abord, pendant qu'ils tournent. Ensuite chacun s'arrête, se déplace et démarre tout seul, l'application en premier. Quand le disque est chiffré et que la configuration n'en contient pas le mot de passe, celui-ci est demandé avant toute copie.

Les deux machines ont besoin d'une version de Rediacc qui connaît ce déplacement. Quand l'une a une version plus ancienne, rien n'est copié, et la commande nomme la machine à mettre à jour : `rdc machine setup <machine>`.

## L'ancien disque

L'ancienne machine garde le disque de chaque application au moins 7 jours après son démarrage sur la nouvelle machine. Le disque reste plus longtemps quand l'ancienne machine est éteinte entre-temps, car seules les heures où elle fonctionne comptent. Rien ne démarre à partir de ce disque. `rdc repo deleted list` l'affiche avec son échéance. Avec `--keep-source`, il reste jusqu'à ce qu'une personne le supprime, à un terminal : `rdc repo delete my-app@server-1 --now`.

Pour ramener l'application avec tout ce qui a été écrit depuis, utilisez la même commande dans l'autre sens. C'est possible immédiatement. Tant que l'ancien disque est là, seules les différences sont transférées :

```bash
rdc repo migrate my-app --to server-1
```

L'ancien disque est seulement lu pour cela. Il garde sa propre échéance, si bien que l'ancienne machine a alors deux disques de l'application : celui qui est utilisé, et le plus ancien. `rdc repo deleted list` nomme les deux. Une personne à un terminal supprime le plus ancien avec `rdc repo delete my-app@server-1 --old-disk`. D'ici là, l'application ne peut être ni supprimée ni déplacée à nouveau.

Pour reprendre l'ancien disque tel quel, sans ce qui a été écrit depuis, supprimez d'abord l'application sur la nouvelle machine, pour que deux exemplaires ne reçoivent jamais de nouvelles données, puis récupérez l'ancien disque :

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

Une application qui a des forks est nommée avec son tag dans la suppression, ici `my-app:latest@server-2`.

## Quand un déplacement s'interrompt

La commande dit où se trouvent l'application et chaque fork : sur l'ancienne machine, sur la nouvelle, ou arrêtés entre les deux avec leurs données complètes. À côté de chacun figure la commande qui permet de continuer. Dans la plupart des cas, c'est de nouveau la même commande `rdc repo migrate`, qui interroge les deux machines et reprend là où le déplacement s'est arrêté. `rdc repo status my-app` signale aussi un déplacement encore ouvert, avec les deux voies possibles : la commande qui le termine et celle qui l'abandonne.

Pour abandonner un déplacement tant que l'application est encore sur l'ancienne machine, nommez la même cible avec `--abandon` :

```bash
rdc repo migrate my-app --to server-2 --abandon
```

L'application reste là où elle est, et la copie qui attend sur la cible est supprimée. La commande dit aussi lesquels, parmi l'application et ses forks, sont en cours d'exécution. Un déplacement qui s'interrompt laisse arrêté ce qui l'était avant lui. Juste après une interruption, la machine est peut-être encore en train de redémarrer l'application : la commande demande alors de recommencer dans quelques minutes. Un déplacement plus avancé ne peut plus être abandonné : la commande refuse et indique la commande qui le termine. `--abandon` fonctionne aussi pour une application supprimée entre-temps sur son ancienne machine. Seule une personne peut abandonner un tel déplacement, et seulement tant que l'ancienne machine prouve qu'elle possède encore le disque complet.

![Migration à chaud d'un dépôt](/img/repo-migrate-flow.svg)

## Options

| Option | Description |
|---|---|
| `--to <place>` | Machine ou cluster de destination |
| `--provision <provider>` | Provisionner d'abord la cible via un fournisseur cloud, par exemple `hetzner` ou `linode` |
| `--checkpoint` | Non accepté dans cette version. L'application démarre à partir de son disque |
| `--bwlimit <limit>` | Plafond de transfert, par exemple `12.5M`, `12Mi` ou `100Mbps` |
| `--skip-dns` | Laisser les enregistrements DNS inchangés |
| `--keep-source` | Conserver l'ancien disque jusqu'à ce qu'une personne le supprime. Sans cette option, il est supprimé après au moins 7 jours |
| `--abandon` | Abandonner un déplacement interrompu, tant que l'application est encore sur l'ancienne machine |
| `--delta-base <guid>`, `--strategy <strategy>` | Contrôle avancé du delta de bascule. Voir [transfert delta](/fr/docs/repo-branching-delta) |

## Push ou migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Opération | Copie | Déplacement |
| Source ensuite | Inchangée | Arrêtée, son disque conservé au moins 7 jours, ou avec `--keep-source` jusqu'à ce qu'une personne le supprime |
| Interruption | Aucune | Brève bascule |
| Mise à jour du DNS | Non | Oui, sauf avec `--skip-dns` |
| Usage typique | Sauvegarde, clone de préproduction | Remplacement de machine |

## Nettoyer les restes

Après la suppression de dépôts ou la reprise après des opérations en échec, des répertoires de montage orphelins et des fichiers de verrou peuvent subsister. Prévisualisez, puis supprimez-les :

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Seules les ressources sans image de dépôt correspondante sont supprimées, et les répertoires de montage non vides ne sont jamais supprimés. Voir [Nettoyage](/fr/docs/pruning) pour l'ensemble des options.

## Voir aussi

- [Dépôts](/fr/docs/repositories)
- [Tutoriel de migration à chaud](/fr/docs/tutorial-live-migration)
- [Guide de migration](/fr/docs/migration)
