---
title: Mises à niveau sans risque
description: "Testez les mises à niveau de base de données sans risque grâce aux forks instantanés, aux sauvegardes planifiées et à une promotion."
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: fr
sourceHash: "723b6fe2c2aba9e6"
sourceCommit: "b8478c7ce6539c18f938db5312fe5a9b54b45ea7"
---

> **Testez tout. Ne risquez rien. Mettez à niveau en toute confiance.**

Remarque rapide : Rediacc n'a pas encore de clients en production. Il s'agit d'un exemple de cas d'utilisation montrant comment l'architecture gère ce scénario en pratique, et non d'une étude de cas d'un déploiement réel. Une telle taille exige une commande Enterprise qui l'autorise : sans elle, une application peut contenir jusqu'à 1 To.

**Scénario de crise :** lors d'une mise à niveau de la base de données, une **erreur inattendue** s'est produite et a empêché de revenir à l'ancienne version ou de passer à la nouvelle. Les clients ne pouvaient pas accéder aux systèmes et plus de 5 000 employés ne pouvaient pas travailler. La seule solution a été une restauration complète du système, coûtant des heures de travail d'ingénierie tandis que l'entreprise était hors ligne.

## Le problème

Mehmet gère les bases de données de production que son équipe ne peut pas se permettre de mettre hors ligne. Aujourd'hui, il met à niveau une **base de données PostgreSQL de 100 To de la version 13 à la version 14**. Son plan :

1. **Effectuer une sauvegarde** → Cependant, la sauvegarde prend **plusieurs jours** en raison de la taille des données
2. **Effectuer la mise à niveau le week-end** → Les départements sont informés d'une panne le **samedi de 01h00 à 05h00**

## Impact de la crise

* Une **erreur inattendue** se produit lors de la mise à niveau
* La base de données **ne peut ni revenir à l'ancienne version ni passer à la nouvelle version**
* Même les équipes d'assistance externes ne peuvent pas résoudre le problème

**Impacts :**
* Les clients **ne peuvent pas accéder aux systèmes de paiement et de commande**
* Les employés de l'entreprise (**5 000+ personnes**) ne peuvent pas travailler
* **La perte de réputation** et l'augmentation des plaintes commencent

**Solution temporaire :**
* La dernière sauvegarde est chargée sur **un nouveau serveur** → **Le coût du matériel double**
* Les données du jeudi et du vendredi sont **uniquement dans l'environnement en direct**, ce qui entraîne une perte de données
* **Deux bases de données avec des versions différentes** sont créées → Augmentation des incohérences

## Solution Rediacc

Voici ce qui change avec Rediacc :

![Risk-Free Upgrades](/img/risk-free-upgrades.svg)

### 1. **Clonage instantané**
* Un **clone de la base de données de 100 To est créé en quelques secondes**
* Les tests de mise à niveau sont effectués **sans affecter le système live**

### 2. **Sauvegardes planifiées**
* Une [stratégie de sauvegarde](/fr/docs/backup-restore-schedules) horaire conserve un point de restauration pour chaque heure, et chaque exécution ne téléverse que les cellules modifiées
* Une étape échouée de la répétition est refaite à partir d'un fork neuf ; les sauvegardes sont les points de restauration du système live, et non un relevé de l'étape qui a échoué

### 3. **Promotion**
* Si la mise à niveau échoue sur le fork, **l'environnement live n'est pas affecté**
* Si elle réussit, `rdc repo promote` échange les données du fork sous l'identité du dépôt live et conserve les anciennes données comme fork de sauvegarde, de sorte qu'une promotion de ce fork annule l'opération
* La promotion arrête les deux dépôts pour l'échange, et les écritures reçues par le système live après le fork ne figurent pas dans les données promues, sauf si la mise à niveau est refaite sur le dépôt live ou si les écritures sont d'abord gelées (`rdc repo freeze`)

## Résultat

**Économies de temps et d'argent :**
* Une copie complète pour répéter a pris **quelques secondes au lieu d'une sauvegarde de plusieurs jours** ; la première sauvegarde de 100 To prend toujours autant de temps que le téléversement

**Mise à niveau sans risque :**
* Les erreurs ont d'abord été trouvées sur le fork, **avant de toucher au système en production**

**Interruption courte et planifiée :**
* La seule interruption est l'arrêt et l'échange de la promotion, au lieu d'une fenêtre de week-end
