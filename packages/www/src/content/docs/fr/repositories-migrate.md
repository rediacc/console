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
sourceHash: "43077971f9f377e3"
sourceCommit: "56c804ff06f0195b2f8e3d6748a08b1097e9fdf1"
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

Par défaut, les images sources sont supprimées une fois le déplacement réussi. Passez `--keep-source` pour les conserver.

![Migration à chaud d'un dépôt](/img/repo-migrate-flow.svg)

## Options

| Option | Description |
|---|---|
| `--to <place>` | Machine ou cluster de destination |
| `--provision <provider>` | Provisionner d'abord la cible via un fournisseur cloud, par exemple `hetzner` ou `linode` |
| `--checkpoint` | Non accepté pour le moment. L'application démarre à neuf à partir de son disque sur la cible |
| `--bwlimit <limit>` | Plafond de transfert, par exemple `12.5M`, `12Mi` ou `100Mbps` |
| `--skip-dns` | Laisser les enregistrements DNS inchangés |
| `--keep-source` | Conserver les images sources après un déplacement réussi |
| `--delta-base <guid>`, `--strategy <strategy>` | Contrôle avancé du delta de bascule. Voir [transfert delta](/fr/docs/repo-branching-delta) |

## Push ou migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Opération | Copie | Déplacement |
| Source ensuite | Inchangée | Supprimée sauf avec `--keep-source` |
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
