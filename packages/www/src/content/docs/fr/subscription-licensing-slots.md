---
title: "Machines et clusters"
description: "Combien de machines une licence couvre, pourquoi une nouvelle machine est gratuite pendant ses 7 premiers jours, ce qui se passe au-delà de la limite et comment les clusters sont comptés."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: fr
sourceHash: "7ab98f3ff45440c6"
sourceCommit: "78d215d516aad1760ea908dc024e7dc8c27a9927"
---

# Machines et clusters

Une licence couvre jusqu'à 5 machines qui font tourner vos applications, toutes en même temps. Une machine que vous ajoutez est gratuite pendant ses 7 premiers jours.

## Comment une machine est comptée

- Une machine compte à partir du huitième jour après sa première licence d'application, tant qu'elle en détient une en cours.
- Vous pouvez avoir en même temps autant de nouvelles machines que votre offre en couvre, et jamais plus de 100 sauf indication contraire de votre commande. Un nouveau travail sur une machine de plus est refusé et rien n'est créé. Restaurer vos propres données y fonctionne quand même ; si votre `rdc` est ancien, mettez-le d'abord à jour.
- Une machine est reconnue à l'identité de son matériel et de son système. Une machine déplacée sur un nouveau matériel reste la même pendant 40 jours, ou 72 heures sur une offre gratuite qui n'a jamais rien payé. Un système réinstallé est une nouvelle machine.
- Une machine qui stocke seulement une copie envoyée, jamais démarrée, ne compte pas.

| Offre | Machines couvertes | Nouvelles machines à la fois |
|---|---|---|
| Compte gratuit | 2 | 2 |
| Professional, gratuit si vous êtes éligible | 3 (1 jusqu'à la fin de l'approbation) | 3 (1) |
| Professional | 5 par licence | autant |
| Business | 5 par licence | autant, 100 au plus |
| Enterprise | 5 par licence, ou le nombre de la commande | 100, ou le nombre de la commande |

## Retirer une machine

Retirez une machine que vous n'utilisez plus et sa place est libre aussitôt. Ce qui y tourne continue de tourner. Si elle sert encore après 7 jours, elle revient d'elle-même à son prochain renouvellement ou à sa prochaine sauvegarde, et compte à nouveau. Un propriétaire ou un administrateur peut retirer une machine et annuler ce retrait dans les 24 heures. Pendant ses 7 premiers jours, la personne qui l'a ajoutée peut aussi la retirer.

## Au-delà de la limite

| Quand | Ce qui attend | Ce qui continue |
|---|---|---|
| Dès le jour où une machine compte et où l'offre est pleine | Le nouveau travail sur les machines en trop : créer, copier, amener une application, restaurer pour un test | Applications en marche, redémarrages, renouvellements, sauvegardes |
| Après 30 jours | Le même travail sur toutes les machines | La même chose, et le déplacement d'une application vers une machine couverte |
| Restaurer vos propres données | N'attend jamais. Si votre `rdc` est ancien, mettez-le d'abord à jour | Fonctionne sur chaque machine |
| De retour dans l'offre | Rien | Tout, aussitôt |

Les machines en trop sont les dernières ajoutées, sauf si un propriétaire ou un administrateur en choisit d'autres. Le propriétaire reçoit un e-mail le jour 5 d'une nouvelle machine qui sera en trop, le jour du dépassement, puis 7 et 23 jours après. Si le compte vous paraît faux, répondez à l'e-mail : une personne le vérifie et les 30 jours sont suspendus.

## Émissions mensuelles de licences de dépôt

La page d'utilisation du portail et `rdc plan status -m <machine>` affichent le compte du mois calendaire en cours (UTC). Une application compte une fois par machine et par mois. Une autre licence pour elle sur cette machine, par exemple avec `rdc plan refresh`, ne compte pas. Les renouvellements faits par la machine et les tentatives échouées ne comptent pas non plus.

## Clusters

Le clustering fait partie d'un accord Enterprise, auprès d'un partenaire local certifié ou directement auprès de Rediacc. Ce n'est pas une option en libre-service.

1. **Un nœud est une machine.** Le cluster lui-même n'est pas compté.
2. **La construction est gratuite.** Un nœud compte dès qu'une application y est placée, et ses 7 premiers jours sont gratuits comme pour toute machine.
3. **Un fork de cluster sur des nœuds existants** n'ajoute aucune machine.
4. **Réduire un cluster** ou le détruire libère les places de ses nœuds.

Les nombres d'activations pour les clusters sont convenus dans la commande. Voir [Contact](/fr/contact) pour engager cette conversation.

## Voir aussi

- [Abonnement et licences](/fr/docs/subscription-licensing)
- [Renouvellement des licences sur les machines](/fr/docs/subscription-licensing-renewal)
