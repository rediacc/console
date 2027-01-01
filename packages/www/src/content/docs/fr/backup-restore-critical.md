---
title: "Sauvegardes de niveau critique"
description: "Déclarez un objectif de protection pour un dépôt qui doit perdre des minutes plutôt qu'une journée, mettez l'application dans un état cohérent avec un hook et ajustez la taille des cellules."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: fr
sourceHash: "ee55e3ed023ec27a"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# Sauvegardes de niveau critique

Un dépôt qui doit perdre des minutes plutôt qu'une journée déclare un objectif de protection. Les instantanés s'exécutent alors à une cadence courte, seules les cellules modifiées sont envoyées, et le compte surveille l'objectif.

## Déclarer un objectif

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Mesurez l'ampleur des modifications du dépôt avec `rdc backup churn`. Le résultat donne une projection et une recommandation de taille de cellule.
2. Déclarez l'objectif pour un dépôt avec `--repo-rpo <repo>=<duration>`, ou pour chaque dépôt couvert par la stratégie avec `--rpo <duration>` (au moins `5m`, `none` l'efface).
3. Lisez l'estimation de coût mensuel que la commande affiche. Un dépôt sans mesure est refusé tant que `churn` n'a pas été exécuté, ou que `--no-estimate` n'est pas passé. `--dry-run` montre la modification sans l'écrire.

L'objectif est une fenêtre de perte : le temps entre la dernière modification qu'une restauration peut ramener et une défaillance, durée de l'envoi comprise. Une exécution qui se termine plus tard que l'objectif est un manquement même lorsque l'instantané réussit. `rdc machine health` affiche la valeur atteinte à côté de l'objectif.

Un dépôt inchangé enregistre une exécution `unchanged` au lieu d'un nouvel instantané. Chaque exécution a une échéance : une exécution bloquée est donc tuée et compte comme un manquement. Les dépôts d'une même machine partagent un seul créneau d'exécution.

## Alertes de manquement d'objectif

Un flux assorti d'un objectif envoie sa propre alerte lorsque sa prochaine exécution est en retard ou que ses trois dernières exécutions ont manqué l'objectif, au plus une fois par flux toutes les 6 heures. L'alerte nomme l'objectif, la valeur atteinte et le motif. La détection s'exécute toutes les heures, une alerte peut donc suivre un manquement avec jusqu'à une heure de retard. Un flux sans objectif reste sur le récapitulatif quotidien.

## Hook de pré-sauvegarde

Un dépôt peut mettre son application dans un état cohérent autour du gel grâce à deux fonctions facultatives du Rediaccfile.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Lors d'une exécution à chaud, `backup_prepare` s'exécute, le système de fichiers est gelé, puis `backup_finish` s'exécute toujours ensuite, même après un échec de la préparation. L'envoi ne démarre qu'après le retour de `backup_finish`, de sorte que l'application n'est jamais retenue pendant l'envoi. Chaque fonction expire au bout de 30 secondes par défaut (300 au maximum) et est tuée au-delà. Un instantané qui a utilisé le hook est enregistré comme `app-quiesced`, et un sans hook comme `crash-consistent`. Une exécution à froid n'utilise jamais le hook.

Le hook est du code du dépôt et s'exécute sans les identifiants de sauvegarde. Un hook qui échoue ou expire est consigné et signalé, et une fin de hook expirée déclenche une alerte immédiate, car l'application peut encore être figée.

## Taille des cellules

La cellule par défaut fait 4 Mio. Un dépôt à petites écritures dispersées, comme un stockage de messagerie, envoie bien moins d'octets avec 1 Mio, alors que de grosses écritures groupées ne gagnent rien avec une cellule plus petite. `rdc backup churn` recommande une taille, et `--repo-cell-size mail=1M` l'applique avec `strategy set`.

Changer la taille des cellules réinitialise le dépôt : chaque cellule est envoyée de nouveau, facturée comme active jusqu'à ce que la rétention abandonne l'ancienne chaîne, et les forks sur l'ancienne grille cessent de se dédupliquer. Une exécution planifiée ne modifie jamais la grille d'elle-même. Une taille qui découperait l'image en plus de 262 144 cellules est refusée.

## Voir aussi

- [Rétention et stockage](/fr/docs/backup-restore-retention)
- [Sauvegardes planifiées](/fr/docs/backup-restore-schedules)
- [Vérification et réparation](/fr/docs/backup-restore-verify)
