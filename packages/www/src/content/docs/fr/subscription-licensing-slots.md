---
title: "Emplacements de machine et clusters"
description: "Comment les licences flottantes réservent et libèrent des emplacements de machine, en quoi l'émission diffère du renouvellement, et comment les clusters sont mesurés."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: fr
sourceHash: "3d270cd7686f5ccc"
sourceCommit: "e3fe4aeea5dfda6e29051ba8458d1b52ad4ac872"
---

# Emplacements de machine et clusters

Chaque licence flottante couvre une machine. Le serveur de comptes suit quelles machines détiennent un emplacement et refuse d'ajouter de la capacité au-delà de l'abonnement. Le nombre de licences par offre figure sur la [page des tarifs](/fr/pricing).

## Comment un emplacement est détenu

Une machine détient un emplacement tant qu'elle crée, copie, déplace ou restaure un serveur, ou renouvelle la licence d'un serveur en marche, et pendant les 5 heures qui suivent. Chacune de ces opérations relance les 5 heures, puis l'emplacement se libère de lui-même. Entre ces moments, un serveur en marche ne détient aucun emplacement, et il continue de fonctionner dans tous les cas. Un seul emplacement peut donc couvrir plusieurs machines sur un mois, tant qu'elles ne sont pas toutes actives en même temps.

Le plafond vient de l'abonnement : un nombre négocié prend donc effet dès qu'il est défini. L'offre Gratuit dispose de 1 emplacement, Professional, gratuit si vous êtes éligible, de 3, et une offre payante d'un emplacement par licence flottante.

## L'émission bloque, le renouvellement non

- **Émettre une nouvelle licence s'arrête au plafond.** Lorsque tous les emplacements sont pris, la demande échoue avec `MAX_MACHINES_REACHED` et rien n'est provisionné.
- **Renouveler une licence existante ne s'arrête jamais.** Une machine qui renouvelle alors que tous les emplacements sont pris continue de fonctionner, et son emplacement est signalé comme dépassant la limite. Le signalement apparaît dans le portail sous Paramètres > Utilisation > Emplacements de machine et dans `rdc plan status`, et il disparaît lorsque la machine revient dans la limite.

Une machine qui renouvelle une licence qu'elle détient déjà n'est pas une nouvelle capacité, et la refuser arrêterait les sauvegardes sur une infrastructure déjà payée.

## Émissions mensuelles de licences de dépôt

La page d'utilisation du portail et `rdc plan status -m <machine>` affichent le compte du mois calendaire en cours (UTC). Le compte inclut les premières émissions et les rafraîchissements qui renvoient une licence nouvellement signée. Les tentatives échouées et les entrées de lot inchangées ne sont pas comptées.

## Clusters

Le clustering est vendu par l'intermédiaire de partenaires dans le cadre d'un accord Enterprise. Ce n'est pas une option en libre-service.

1. **Un nœud est une machine.** Un cluster n'a pas d'identité de licence. Chaque nœud compte comme une machine autonome.
2. **Pas de mutualisation.** Un nœud réserve son propre emplacement la première fois qu'un dépôt y est placé, avec la même conservation de 5 heures.
3. **Construire est gratuit, placer est mesuré.** Créer le cluster, joindre des nœuds et monter le plan de contrôle n'utilisent aucun emplacement. La mesure commence lorsqu'un dépôt arrive sur un nœud.
4. **Un fork de cluster mesure de nouveau.** Chaque dépôt d'un cluster forké obtient sa propre licence à la première utilisation. Migrer un dépôt entre machines conserve sa licence.
5. **Le renouvellement reste souple.** Un cluster qui a dépassé son nombre continue de fonctionner et signale ses nœuds en dépassement. Ajouter un nœud s'arrête toujours au plafond.

Les nombres d'activations pour les clusters sont convenus dans la commande. Voir [Contact](/fr/contact) pour engager cette conversation.

## Voir aussi

- [Abonnement et licences](/fr/docs/subscription-licensing)
- [Renouvellement des licences sur les machines](/fr/docs/subscription-licensing-renewal)
