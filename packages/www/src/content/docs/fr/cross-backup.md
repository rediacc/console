---
title: Stratégie de sauvegarde croisée
description: Votre sauvegarde échoue au moment même où sa machine tombe. Rediacc réplique les instantanés sur une machine distincte afin qu'une seule défaillance disque ne vous fasse perdre l'essentiel.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: fr
sourceHash: "f117f85c835ef55c"
sourceCommit: "080291626bc44ee7bc452f029b614dfd5c6ca319"
---

> **En cas de sinistre, vos données survivront-elles ? Gardez une copie sur une autre machine.**

**Remarque :** Il s'agit d'un **exemple de cas d'utilisation** montrant comment Rediacc peut résoudre ce problème. Ces scénarios représentent des applications potentielles, pas des études de cas finalisées.

**Scénario de crise :** Un appel client révèle la panne : **défaillance disque**. La dernière sauvegarde du serveur distant remontait à **3 semaines**. Des semaines de données, perdues.

## Le problème

Conserver la seule sauvegarde sur la même machine que les données qu'elle protège n'est pas une stratégie. Un seul événement peut détruire les deux :
* Pannes matérielles 
* Cyberattaques 
* Catastrophes physiques comme la guerre, les tremblements de terre, les incendies, les inondations 
* Une erreur qui efface toute la machine

**Rechercher une solution :** 
* Il est décidé de sauvegarder 20 To de données sur **un serveur distant** 
* Cependant, une copie complète avec les méthodes traditionnelles prend **2 semaines** et sature la connexion

## Impact de la crise

Après un appel client : 
* On remarque que **les services ne fonctionnent pas** 
* Une **panne de disque** est détectée 
* Lors de la vérification du serveur de sauvegarde distant, il est entendu que **la dernière sauvegarde a été effectuée il y a 3 semaines**

**Résultats :** 
* Les tentatives de récupération manuelle du disque **échouent** 
* En raison de 3 semaines de perte de données, **les contrats clients sont annulés** 
* La **réputation de l'entreprise est sérieusement endommagée**

## Solution Rediacc

![Cross Backup Strategy](/img/cross-backup.svg)

### 1. **Première sauvegarde** 
* La première fois que 20 To de données sont transférés vers un serveur distant, cela prend 2 semaines

### 2. **Sauvegardes croisées horaires** 
* Toutes les heures, la copie sur l'autre machine est **mise à jour**, mais **seules les données modifiées** sont transférées

### 3. **Préparation aux scénarios de catastrophe** 
* Les données peuvent être sauvegardées même sur des serveurs **intercontinentaux** 
* Si la machine principale tombe en panne, la copie du dernier passage horaire peut être démarrée sur l'autre machine

## Résultat

**Gain de temps :** 
* Après le premier transfert, chaque passage n'envoie **que les données modifiées**, et non les 20 To à nouveau
* Une panne peut faire perdre les modifications depuis le dernier passage, **jusqu'à 1 heure** si les passages se terminent à temps

**Optimisation des coûts :** 
* Chaque passage horaire n'utilise que la bande passante nécessaire à ses modifications

**Continuité ininterrompue des activités :** 
* Si le serveur principal tombe en panne, la copie démarre sur le second serveur. La durée dépend de l'application
