---
title: "Cycle de vie du Rediaccfile"
description: "Contrôles de santé, classes de réparation, délais d'expiration et ordre d'arrêt pour les fonctions du Rediaccfile."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: fr
sourceHash: "1421e5583a666d9d"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Cycle de vie du Rediaccfile

Au-delà de `up()` et `down()`, un Rediaccfile peut rapporter la santé du dépôt et le réparer. Chaque fonction a une limite de temps, et `down()` a toujours la possibilité de se terminer avant l'arrêt des conteneurs. Les bases sont décrites dans [Services](/fr/docs/services).

## Santé

`health()` rapporte l'état propre du dépôt par son code de sortie : `0` ok, `1` avertissement, `2` erreur, `75` encore en préchauffage (un avertissement). Elle s'exécute avec `rdc repo health`, `rdc machine health` et dans la porte de santé du déploiement.

- Le `health()` de chaque Rediaccfile s'exécute et le pire niveau compte.
- Un dépôt où aucun Rediaccfile ne définit `health()` rapporte aucun contrôle, jamais sain.
- Un délai dépassé est une erreur pour `rdc repo health` et `rdc machine health`. La porte de santé du déploiement le lit comme un préchauffage en cours et réessaie.

## Réparation

`repair()` s'exécute avec `rdc repo repair`, et avec `rdc machine repair` pour un dépôt dont le `health()` n'est pas ok. Elle ne s'exécute que lorsque le `health()` de son propre fichier n'est pas ok, et `health()` s'exécute de nouveau ensuite. Un `repair()` en échec ou expiré est une erreur. Un dépôt encore en préchauffage doit être laissé tranquille.

`repair()` reçoit `REDIACC_HEALTH_LEVEL` (`warning` ou `error`) et `REDIACC_HEALTH_OUTPUT` (la fin de la sortie de `health()`). Une ligne de commentaire déclare le niveau de sécurité de la fonction :

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Classe | Qui l'exécute |
|---|---|
| `auto-safe` | `rdc machine repair` et `rdc repo repair` l'exécutent d'eux-mêmes |
| `auto-with-backup` | S'exécute uniquement avec `--with-backup`, après un instantané réussi |
| `operator-only` | Jamais d'elle-même. `rdc repo repair` demande d'abord ou accepte `--yes`, et `rdc machine repair` ne l'exécute jamais |

Un `repair()` sans déclaration est `operator-only`. `window=only` limite l'exécution à la fenêtre de maintenance de la machine (voir [Supervision](/fr/docs/monitoring#repair)) sauf si `--window-override` est donné. Lorsque plusieurs lignes déclarent une classe, la plus restrictive compte.

## Délais d'expiration

`up()` et `down()` disposent chacun de 10 minutes. Changez cela avec `--up-timeout` et `--down-timeout`, ou avec `RENET_UP_TIMEOUT`, `RENET_DOWN_TIMEOUT`, `RENET_HEALTH_TIMEOUT` et `RENET_REPAIR_TIMEOUT` sur la machine. Un Rediaccfile peut relever une limite avec une ligne de commentaire :

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Clé | Par défaut | Plafond |
|---|---|---|
| `up` | 10 minutes | 60 minutes |
| `down` | 10 minutes | 15 minutes |
| `backup` | 30 secondes | 300 secondes |
| `health` | 30 secondes | 300 secondes |
| `repair` | 5 minutes | 30 minutes |

Une directive ne fait que relever une limite et est ramenée à son plafond : un dépôt ne peut donc pas raccourcir `down()` jusqu'à le faire tuer. Les clés inconnues sont ignorées avec un avertissement. Lors d'un dépassement, la fonction reçoit l'ordre de s'arrêter, puis est tuée 10 secondes plus tard.

## Ordre d'arrêt

Les conteneurs d'un dépôt ne s'arrêtent pas avant la fin de son `down()`. Cela couvre `rdc repo down --unmount`, `machine converge`, un redémarrage du service Docker du dépôt et un arrêt de l'hôte, et `down()` s'exécute une seule fois par arrêt.

- Lorsque `down()` dépasse son délai dans un chemin qui en a d'abord besoin, comme `repo down --unmount`, les conteneurs restent en marche. `--force` continue malgré tout.
- Lorsque `down()` dépasse son délai pendant un arrêt de l'hôte ou un redémarrage du service, il est tué et l'arrêt se poursuit.
- Un plantage du daemon Docker ou de l'hôte, ou une coupure de courant, saute `down()`.

## Voir aussi

- [Services](/fr/docs/services)
- [Démarrage automatique et reprise](/fr/docs/autostart-recovery)
- [Supervision](/fr/docs/monitoring)
