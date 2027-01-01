---
title: "Des sauvegardes qui ne copient que ce qui a changé"
description: "Sauvegardez chaque jour une grande base de données et ne stockez que les données modifiées depuis le dernier passage."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: fr
sourceHash: "c81d9aebd85c1470"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

> **Sauvegarder chaque jour, ne copier que ce qui a changé.**

**Remarque :** Il s'agit d'un **exemple de cas d'utilisation** montrant comment Rediacc sauvegarde une grande base de données. Nous sommes une startup sans clients payants pour l'instant ; traitez donc ceci comme un scénario pour lequel nous avons conçu le produit, et non comme une étude de cas aboutie. Une telle taille exige une commande Enterprise qui l'autorise : sans elle, une application peut contenir jusqu'à 1 To.

## Le problème

Mehmet gère le DevOps dans une entreprise de commerce électronique. L'équipe fait chaque jour une **copie complète** de sa base de données de 10 To.

**Là où l'ancienne approche échoue :**
* Chaque copie complète lit, envoie et stocke **à nouveau les 10 To**
* Le stockage se remplit, alors que peu de choses changent d'un jour à l'autre
* Une copie prend des heures et déborde sur les heures de travail

## Impact de la crise

* Les coûts de stockage sont devenus **insoutenables** pour le budget informatique 
* Les fenêtres de sauvegarde ont dépassé le temps de maintenance disponible 
* Performances du système dégradées lors des opérations de sauvegarde 
* Risque de perte de données accru en raison de sauvegardes incomplètes

## Solution de rediacc

Mehmet a découvert Rediacc. Avec cet outil :

![Diagramme de sauvegarde](/img/backup-optimization.svg)

### Technologie de sauvegarde intelligente 
* Chaque sauvegarde se restaure comme une **sauvegarde complète**, mais seules les **données modifiées** sont physiquement stockées
* Par exemple, s'il y a des **modifications quotidiennes moyennes de 100 Go** dans une base de données de 10 To, le système **enregistre uniquement ces 100 Go**. 
* Chaque instantané se **restaure directement**, sans chaîne d'incréments. Les secrets stockés dans Rediacc ne reviennent pas avec lui et sont redéfinis avec `rdc repo secret set`

### Avantages clés

**1. Économies de coûts** 
* Avec **100 Go** de modifications par jour, un mois de sauvegardes quotidiennes ajoute **environ 3 To** aux 10 To de départ, au lieu de **300 To** de copies complètes quotidiennes

**2. Compatible avec toutes les technologies**
* Rediacc sauvegarde le disque entier d'un dépôt ; il fonctionne donc avec toute base de données qui s'y exécute, par exemple **MySQL, PostgreSQL, MongoDB** ou SQL Server
* Pas besoin de **savoir-faire séparé** pour différents systèmes

**3. Cycles plus rapides, moins de matériel**
* Les sauvegardes suivantes n'envoient que ce qui a changé et durent donc moins longtemps que la première
* Dans cet exemple, chaque sauvegarde suivante copie **99 % de données en moins** qu'une copie complète (100 Go au lieu de 10 To)

## Résultat

Avec Rediacc, l'équipe :
* Occupe **environ 13 To** après un mois dans cet exemple, au lieu de 300 To
* Processus de sauvegarde et de restauration standardisés 
* A répondu à tous ses besoins avec **une solution unique** pour différents systèmes de bases de données
