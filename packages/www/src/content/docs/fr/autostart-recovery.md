---
title: "Démarrage automatique et reprise"
description: "Comment le démarrage automatique relève les dépôts au démarrage, comment le réconciliateur périodique relève ceux qui tombent plus tard, et comment inspecter l'état de la reprise."
category: "Guides"
tags:
  - operations
  - containers
subcategory: operations
order: 5
language: fr
sourceHash: "03b14ffb143cdc05"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# Démarrage automatique et reprise

Les dépôts pour lesquels le démarrage automatique est activé se lancent d'eux-mêmes au démarrage. Si l'un d'eux s'arrête ensuite, un réconciliateur périodique le relève, sans invite ni redémarrage manuel. L'activation et la désactivation du démarrage automatique sont décrites dans [Services : démarrage automatique au boot](/fr/docs/services-autostart).

## Comment fonctionne le démarrage automatique

L'activation du démarrage automatique ajoute un fichier de clé aléatoire comme seconde méthode de déverrouillage du volume chiffré du dépôt, de sorte que la machine le monte sans la clé de disque. La clé de disque continue de fonctionner sans changement. Au démarrage, l'unité `rediacc-autostart.service` monte chaque dépôt en démarrage automatique, démarre son daemon Docker et exécute le hook `up()` du Rediaccfile. À l'arrêt, elle exécute `down()`, arrête Docker et ferme les volumes.

> **Note de sécurité :** le fichier de clé ouvre le dépôt sans la clé de disque. Toute personne disposant de root sur la machine peut monter les dépôts en démarrage automatique. Pesez cela par rapport au modèle de menace avant d'activer le démarrage automatique sur des dépôts sensibles.

Les dépôts créés avant l'existence du déverrouillage rapide par fichier de clé paient une dérivation de clé de plusieurs secondes à chaque montage. Leur conversion est une tâche d'opérateur sur la machine, le dépôt étant démonté.

## Le réconciliateur périodique

Le démarrage automatique au boot s'exécute une fois par démarrage, et le chien de garde du routeur ne redémarre que les conteneurs d'un dépôt monté dont le daemon Docker tourne. Le réconciliateur couvre le reste. L'unité `rediacc-autostart-reconcile.timer` se déclenche environ toutes les 3 minutes et vérifie chaque dépôt en démarrage automatique :

1. Le volume est-il monté ?
2. Son daemon Docker tourne-t-il ?
3. Ses services sont-ils actifs ?

Lorsqu'une vérification échoue, le réconciliateur monte le volume, démarre le daemon et exécute `up()`, en utilisant le fichier de clé. Les dépôts sains, les dépôts détenus par une [sauvegarde à froid](/fr/docs/backup-restore-cold) en cours et les dépôts dans leur fenêtre d'attente sont ignorés.

| Couche | Prend en charge |
|-------|---------|
| Chien de garde du routeur | Un conteneur qui a planté dans un dépôt sain |
| Réconciliateur | Un dépôt dont le volume ou le daemon Docker a disparu |

## Attente progressive et marqueurs d'échec

Un dépôt dont la reprise échoue est retenté avec des délais croissants.

| Nombre d'échecs | Attente avant la tentative suivante |
|---------------|------------------------------|
| 1 | 1 minute |
| 2 | 2 minutes |
| 3 | 5 minutes |
| 4 | 15 minutes |
| 5 | 30 minutes |
| 6 et suivants | 60 minutes |

Après 5 échecs consécutifs, le réconciliateur écrit un fichier marqueur et consigne une erreur. Le marqueur survit à la rotation des journaux et signifie que le dépôt demande l'attention d'un opérateur. La reprise automatique se poursuit, avec une tentative toutes les 60 minutes. Une reprise réussie supprime le marqueur.

Causes courantes :

- Une licence de dépôt non approuvée ou expirée.
- Un fichier de clé supprimé, qui ne laisse aucun moyen de monter sans la clé de disque.
- Un Rediaccfile défectueux, comme une erreur de syntaxe ou un `up()` qui échoue toujours.

## Inspecter la reprise

```bash
systemctl list-timers rediacc-autostart-reconcile.timer
journalctl -u rediacc-autostart-reconcile.service --since "1 hour ago"
ls /var/lib/rediacc/reconcile/failed/
```

Chaque fichier marqueur porte le GUID d'un dépôt. Associez-le à un nom avec `rdc repo list`. Une fois la cause corrigée, la tentative suivante a lieu dans les 60 minutes. Pour réessayer au prochain déclenchement du minuteur, supprimez le marqueur et l'attente enregistrée :

```bash
rm /var/lib/rediacc/reconcile/failed/<guid> /var/lib/rediacc/reconcile/<guid>.json
```

## Voir aussi

- [Services : démarrage automatique au boot](/fr/docs/services-autostart)
- [Sauvegarde et restauration](/fr/docs/backup-restore)
