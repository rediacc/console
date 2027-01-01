---
title: Récupération par voyage dans le temps
description: "Récupérez des données supprimées il y a des semaines à partir d'instantanés du dépôt, même après que les sauvegardes normales les ont dépassées."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: fr
sourceHash: "e627d20115d988d3"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

> **Lorsque d'autres perdent des données pour toujours, vous pouvez voyager dans le temps.**

**Remarque :** Il s'agit d'un **exemple de cas d'utilisation** montrant comment Rediacc gère ce type de problème. Rediacc est une startup. Ce sont des scénarios réalistes pour lesquels le produit a été conçu, pas des études de cas réalisées.

**Scénario de crise :** Un nouvel employé a **accidentellement supprimé** des lignes critiques de votre base de données en direct il y a 3 semaines. Votre système de sauvegarde ne conserve que 2 semaines d'historique. Avec une configuration normale, ces données sont perdues.

## Le problème

Mehmet gère la base de données pour une grande plateforme de commerce électronique. Un matin, les clients commencent à se plaindre que les enregistrements de commandes passées **ne sont pas visibles** d'aucune manière. Il enquête. Un ingénieur nouvellement embauché avait **accidentellement supprimé** des lignes critiques de la base de données en direct il y a 3 semaines, **se connectant à la base de données en direct au lieu de l'environnement de test**. L'erreur classique. Chaque administrateur de base de données l'a soit commise lui-même, soit vu un nouvel employé la commettre.

**Système de sauvegarde existant :**
* Les sauvegardes complètes sont effectuées une fois par semaine
* **Les sauvegardes incrémentielles** sont enregistrées quotidiennement

**Le dilemme :** la suppression a eu lieu **avant la plus ancienne sauvegarde encore conservée**, donc les données perdues ne figurent dans aucun fichier de sauvegarde. Les sauvegardes quotidiennes ne contiennent **que les modifications des 2 dernières semaines**, donc **les lignes supprimées ne peuvent pas être récupérées**.

## Impact de la crise

En raison de la perte de données :
* L'entreprise **ne peut pas traiter les demandes de remboursement** de ses clients
* Des incohérences surviennent dans le système de paiement
* Les plaintes se propagent rapidement sur les réseaux sociaux

**Résultats :**
* L'équipe d'assistance client est soumise à **une pression intense**
* La réputation de l'organisation est **rapidement endommagée**
* La récupération manuelle ne ramène **qu'une partie des données**

**Défi supplémentaire :**
* Pour réduire les coûts de stockage, l'organisation conserve **uniquement les 2 dernières semaines de sauvegardes**
* Les données supprimées ne figurent pas dans les **sauvegardes récentes**

## Solution Rediacc

Voici la configuration de machine à voyager dans le temps que Mehmet construit avec Rediacc :

![Time Travel Recovery](/img/time-travel-recovery.svg)

### 1. **Instantanés**
* Une stratégie de sauvegarde prend toutes les heures un instantané du dépôt, et une politique de rétention conserve les instantanés plus de 3 semaines
* Ces instantanés couvrent également les moments juste avant la suppression des données

### 2. **Remonter dans le temps**
* Mehmet choisit un moment juste avant la suppression avec `rdc backup restore --at`
* L'instantané d'il y a 3 semaines est restauré sous un nouveau nom, à côté de la base de données en production. La durée dépend de sa taille

### 3. **Récupération complète**
* La copie restaurée contient encore les lignes supprimées. Mehmet les recopie dans la base de données en production
* Une restauration ne ramène pas les secrets stockés dans Rediacc. Mehmet redéfinit ceux dont la copie a besoin avec `rdc repo secret set`

## Résultat

* Les lignes supprimées sont **de retour dans la base de données en production**
* La base de données en production **a continué de fonctionner** pendant la restauration
* Chaque instantané horaire n'a stocké **que les données modifiées**
