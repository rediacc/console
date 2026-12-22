---
title: "Emplacements de machine et clusters"
description: "Comment les licences flottantes réservent et libèrent des emplacements de machine, combien de machines différentes une licence couvre en un mois, en quoi l'émission diffère du renouvellement, et comment les clusters sont mesurés."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: fr
sourceHash: "dcc886e5a8c9e94f"
sourceCommit: "43462924e7e06e84093c7bae1192bfc215e0ed55"
---

# Emplacements de machine et clusters

Chaque licence flottante couvre une machine à la fois. Le serveur de comptes suit quelles machines détiennent un emplacement et refuse d'ajouter de la capacité au-delà de l'abonnement. Le nombre de licences par offre figure sur la [page des tarifs](/fr/pricing).

## Comment un emplacement est détenu

Une machine détient un emplacement tant qu'elle crée, copie, déplace ou restaure un serveur, ou renouvelle la licence d'un serveur en marche, et pendant les 5 heures qui suivent. Chacune de ces opérations relance les 5 heures, puis l'emplacement se libère de lui-même. Un rafraîchissement de licence qui ne change rien, parce que toutes les licences de la machine sont encore à jour, ne détient aucun emplacement. Entre ces moments, un serveur en marche ne détient aucun emplacement, et il continue de fonctionner dans tous les cas. Un seul emplacement peut donc servir plusieurs machines dans un mois, l'une après l'autre, dans la limite mensuelle décrite ci-dessous.

Le plafond vient de l'abonnement : un nombre négocié prend donc effet dès qu'il est défini. L'offre Gratuit dispose de 1 emplacement, Professional, gratuit si vous êtes éligible, de 3, et une offre payante d'un emplacement par licence flottante.

### Machines différentes sur un mois

À partir du 17 janvier 2027, date d'entrée en vigueur de la version 2026-12-18 des Conditions d'utilisation, chaque licence couvre jusqu'à 5 machines différentes par mois civil (UTC), l'une après l'autre. Sur une offre fournie gratuitement, ce chiffre est de 3 par emplacement de machine : 3 machines par mois sur l'offre Gratuit, 9 sur Professional gratuit et 3 tant que Professional gratuit fonctionne avec des limites provisoires. Ces chiffres sont mutualisés sur l'ensemble de l'abonnement, et un Bon de commande peut fixer un autre chiffre.

- Seule la mise sous licence d'une machine pas encore comptée ce mois-là est refusée. Les renouvellements, les sauvegardes et le travail sur une machine déjà comptée ce mois-là ne le sont jamais.
- Un serveur déplacé vers un nouveau matériel pendant la grâce de 40 jours décrite dans [Déplacer une VM](/fr/docs/subscription-licensing-operations#moving-a-vm) compte comme la même machine.

## L'émission bloque, le renouvellement non

- **Émettre une nouvelle licence s'arrête au plafond.** Lorsque tous les emplacements sont pris, créer, copier, déplacer ou restaurer un serveur sur une machine qui ne détient aucun emplacement échoue avec `MAX_MACHINES_REACHED` et rien n'est provisionné. Cela fonctionne de nouveau dès qu'un emplacement se libère ou que des licences sont ajoutées.
- **Sur une offre payante, renouveler une licence existante ne s'arrête jamais.** Une machine qui renouvelle alors que tous les emplacements sont pris continue de fonctionner, que la machine se renouvelle d'elle-même ou que `rdc` la renouvelle pour elle, et son emplacement est signalé comme dépassant la limite. Le signalement apparaît dans le portail sous Paramètres > Utilisation > Emplacements de machine et dans `rdc plan status`, et il disparaît lorsque la machine revient dans la limite. Les sauvegardes continuent.
- **Sur une offre fournie gratuitement, un renouvellement au-delà de la limite est refusé** avec `RENEWAL_OVER_MACHINE_LIMIT`, sauf pendant les 30 jours qui suivent la fin d'une offre payante. La licence installée reste en place, et la machine continue de fonctionner avec elle jusqu'à son expiration définitive.

Sur une offre payante, une machine qui renouvelle une licence qu'elle détient déjà n'est pas une nouvelle capacité, et la refuser arrêterait les sauvegardes sur une infrastructure déjà payée.

## Émissions mensuelles de licences de dépôt

La page d'utilisation du portail et `rdc plan status -m <machine>` affichent le compte du mois calendaire en cours (UTC). Le compte inclut les premières émissions et les rafraîchissements qui renvoient une licence nouvellement signée. Les tentatives échouées et les entrées de lot inchangées ne sont pas comptées.

## Clusters

Le clustering fait partie d'un accord Enterprise, auprès d'un partenaire certifié de votre pays ou directement auprès de Rediacc. Ce n'est pas une option en libre-service.

1. **Un nœud est une machine.** Un cluster n'a pas d'identité de licence. Chaque nœud compte comme une machine autonome.
2. **Pas de mutualisation.** Un nœud réserve son propre emplacement la première fois qu'un dépôt y est placé, avec la même conservation de 5 heures.
3. **Construire est gratuit, placer est mesuré.** Créer le cluster, joindre des nœuds et monter le plan de contrôle n'utilisent aucun emplacement. La mesure commence lorsqu'un dépôt arrive sur un nœud.
4. **Un fork de cluster mesure de nouveau.** Chaque dépôt d'un cluster forké obtient sa propre licence à la première utilisation. Migrer un dépôt entre machines conserve sa licence.
5. **Le renouvellement reste souple.** Un cluster qui a dépassé son nombre continue de fonctionner et signale ses nœuds en dépassement. Ajouter un nœud s'arrête toujours au plafond.

Les nombres d'activations pour les clusters sont convenus dans la commande. Voir [Contact](/fr/contact) pour engager cette conversation.

## Voir aussi

- [Abonnement et licences](/fr/docs/subscription-licensing)
- [Renouvellement des licences sur les machines](/fr/docs/subscription-licensing-renewal)
