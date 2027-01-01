---
title: "Machines et clusters"
description: "Combien de machines une licence couvre, pourquoi une nouvelle machine est gratuite pendant ses 7 premiers jours, ce qui se passe au-delà de la limite et comment les clusters sont comptés."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: fr
sourceHash: "fe45ab4fe73577b3"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# Machines et clusters

Une licence couvre jusqu'à 5 machines qui font tourner les applications du client, toutes en même temps. Une nouvelle machine est gratuite pendant ses 7 premiers jours : un court test, un déplacement ou un remplacement sur une autre machine n'exige donc aucune licence supplémentaire. Le nombre de licences par forfait figure sur la [page des tarifs](/fr/pricing).

## Comment une machine est comptée

- Une machine compte à partir du huitième jour après sa première licence d'application, tant qu'une application y détient une licence dont la date de renouvellement n'est pas dépassée.
- Il peut y avoir en même temps autant de nouvelles machines que le forfait en couvre, et jamais plus de 100 sauf indication contraire de la commande. Un nouveau travail sur une machine de plus est refusé et rien n'est créé. La restauration des données du client y fonctionne quand même ; avec un `rdc` ancien, il faut d'abord le mettre à jour.
- Une machine est reconnue à l'identité de son matériel et de son système. Une machine déplacée sur un nouveau matériel reste la même si sa licence est rafraîchie dans les 40 jours suivant son émission, ou dans les 72 heures sur un forfait gratuit pour lequel rien n'a jamais été payé. Un système réinstallé est une nouvelle machine.
- Une machine qui stocke seulement une copie envoyée, jamais démarrée, ne compte pas.

| Forfait | Machines couvertes | Nouvelles machines à la fois |
|---|---|---|
| Compte gratuit | 2 | 2 |
| Professional, gratuit pour les clients éligibles | 3 (1 jusqu'à la fin de l'approbation) | 3 (1) |
| Professional | 5 par licence | autant |
| Business | 5 par licence | autant, 100 au plus |
| Enterprise | 5 par licence, ou le nombre de la commande | 100, ou le nombre de la commande |

## Retirer une machine

Quand une machine qui n'est plus utilisée est retirée, sa place est libre aussitôt. Tout ce qui s'y trouve continue de fonctionner : les applications, les renouvellements de licence, les sauvegardes et la restauration des données du client. Seul le nouveau travail y attend pendant 7 jours. Si la machine est encore utilisée après 7 jours, elle revient d'elle-même et compte de nouveau. Une machine éteinte reste retirée. Un propriétaire ou un administrateur peut retirer toute machine et annuler ce retrait dans les 24 heures. Pendant ses 7 premiers jours, la personne qui a ajouté une machine peut aussi la retirer, et annuler ce retrait de la même façon.

## Au-delà de la limite

Avec plus de machines que le forfait n'en couvre, rien de ce qui tourne ne s'arrête, et il n'y a pas de frais supplémentaires.

| Quand | Ce qui attend | Ce qui continue |
|---|---|---|
| Dès le jour où une machine compte et où le forfait est plein | Le nouveau travail sur les machines en trop : créer, copier, amener une application, restaurer pour un test | Applications en marche, redémarrages, renouvellements, sauvegardes |
| Après 30 jours | Le même travail sur toutes les machines | La même chose, et le déplacement d'une application vers une machine couverte |
| Restaurer les données du client | N'attend jamais. Avec un `rdc` ancien, il faut d'abord le mettre à jour | Fonctionne sur chaque machine, même sur une machine retirée |
| De retour dans le forfait, après le retrait d'une machine ou l'ajout d'une licence | Rien | Tout, aussitôt |

Les machines en trop sont les dernières ajoutées, sauf si un propriétaire ou un administrateur en choisit d'autres. Le propriétaire reçoit un e-mail le jour 5 d'une nouvelle machine qui sera en trop, le jour du dépassement, puis 7 et 23 jours après. Les trois derniers nomment les machines en trop et le jour à partir duquel le nouveau travail attend sur toutes les machines. Ce délai commence avec l'e-mail signalant le dépassement. Si le compte paraît faux, il suffit de répondre à l'e-mail ou d'écrire au [support](/fr/contact) : une personne le vérifie. Jusqu'à la réponse, aucun travail n'attend à cause du compte et les 30 jours sont suspendus.

## Émissions mensuelles de licences de dépôt

La page d'utilisation du portail et `rdc plan status -m <machine>` affichent le compte du mois calendaire en cours (UTC). Une application compte une fois par machine et par mois. Une autre licence pour elle sur cette machine, par exemple avec `rdc plan refresh`, ne compte pas. Les renouvellements faits par la machine et les tentatives échouées ne comptent pas non plus.

## Clusters

Le clustering fait partie d'un accord Enterprise, auprès d'un partenaire local certifié ou directement auprès de Rediacc. Ce n'est pas une option en libre-service.

1. **Un nœud est une machine.** Le cluster lui-même n'est pas compté, mais chaque nœud qui exécute des applications l'est.
2. **La construction est gratuite.** Créer le cluster, joindre des nœuds et monter le plan de contrôle n'exigent aucune licence. Un nœud compte dès qu'une application y est placée, et ses 7 premiers jours sont gratuits comme pour toute machine.
3. **Un fork de cluster sur des nœuds existants** n'ajoute aucune machine. Chaque dépôt du cluster forké obtient sa propre licence à la première utilisation.
4. **Réduire un cluster** ou le détruire libère les places de ses nœuds.
5. **La croissance n'arrête rien.** Un cluster qui a plus de nœuds que le forfait n'en couvre continue de fonctionner. Le nouveau travail attend comme décrit sous [Au-delà de la limite](#over-the-limit).

Le nombre de machines pour les clusters est convenu dans la commande. Voir [Contact](/fr/contact) pour engager cette conversation.

## Voir aussi

- [Abonnement et licences](/fr/docs/subscription-licensing)
- [Renouvellement des licences sur les machines](/fr/docs/subscription-licensing-renewal)
