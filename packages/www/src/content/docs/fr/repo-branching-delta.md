---
title: "Push et pull en delta"
description: "Transférez uniquement les blocs modifiés d'un dépôt entre machines, à partir d'une base immuable présente aux deux extrémités."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: fr
sourceHash: "d8c930220364651e"
sourceCommit: "b389db63c496da16f6b73e9c0f0b6bf3becb1395"
---

# Push et pull en delta

Lorsque la même base immuable existe sur deux machines, `rdc repo push` et `rdc repo pull` ne déplacent que les blocs modifiés au lieu de l'image chiffrée entière. Un dépôt de 1 Go avec quelques blocs modifiés se transfère en mégaoctets.

## Delta automatique

Aucune option n'est nécessaire dans le cas normal. Après un push complet, la CLI conserve l'image envoyée comme base immuable sur les deux machines et l'enregistre. Le push suivant de ce dépôt n'envoie que le delta.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Un nouveau push complet d'un fork existant exige `--force`, car il remplace toute l'image.

## Épingler une base

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` nomme un commit immuable qui existe sur les deux machines. Il doit être identique aux deux extrémités, ce que garantit un commit ou un fork `--immutable`.
- `--strategy <auto|physical|shared>` contrôle la façon dont les blocs modifiés sont détectés. `auto` convient dans presque tous les cas.
- `pull --force` écrase un dépôt local existant.

## Limites

- Le transfert delta ne fonctionne qu'entre machines. Un push vers un stockage objet cloud envoie toujours l'image complète.
- La base doit être présente et identique octet pour octet sur les deux machines.

Voir le [tutoriel sur le transfert delta](/fr/docs/tutorial-delta-transfer) pour un exemple complet.

## Voir aussi

- [Branches à la manière de Git](/fr/docs/repo-branching)
- [Migrer un dépôt](/fr/docs/repositories-migrate)
