---
title: Clients, affaires et offres des partenaires
description: "Comment les partenaires gèrent les clients et les licences d'évaluation, enregistrent des affaires et construisent des offres pour les clients."
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: fr
sourceHash: "6a8cec7bd6e668fa"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Clients, affaires et offres des partenaires

Ces pages sous **/account/partner** couvrent le travail commercial d'un partenaire : clients, évaluations, affaires enregistrées et offres.

## Clients

La page **/account/partner/customers** liste les organisations que le partenaire gère, avec recherche par entreprise ou par contact.

1. Sélectionnez **Ajouter un client** et saisissez l'entreprise, un nom de contact et, si vous le souhaitez, un e-mail de contact.
2. L'ajout n'envoie aucun e-mail. Le contact reçoit un lien de connexion lorsque la première offre est émise.
3. Un e-mail de contact manquant peut être ajouté une fois depuis la liste.

Un client appartient à un seul partenaire.

## Licences d'évaluation

La page client **/account/partner/customers/:id** affiche les coordonnées et les licences d'évaluation.

- **Envoyer le lien de connexion** envoie au client un e-mail avec un lien de connexion.
- **Émettre une licence d'évaluation** crée une évaluation pour un nombre de jours choisi, jusqu'à un maximum. Chaque client a une licence active, et le partenaire a une limite d'évaluations simultanées.
- Chaque licence peut être téléchargée, renvoyée par e-mail ou révoquée. La révocation met fin à l'accès du client.

Les clients voient les évaluations dans l'onglet Essais décrit dans [Abonnement et licences](/fr/docs/subscription-licensing).

## Affaires

Enregistrer une affaire protège la marge du partenaire sur une opportunité pendant 90 jours une fois l'affaire approuvée.

1. Ouvrez **/account/partner/deals/new**.
2. Choisissez un client existant ou saisissez-en un nouveau (entreprise et domaine).
3. Saisissez la valeur et la devise, une date de clôture prévue suffisamment éloignée, et une description. Les renouvellements ne peuvent pas être enregistrés comme de nouvelles affaires.
4. Soumettez pour approbation.

La liste **/account/partner/deals** affiche le numéro, le client, la valeur, le statut et la fenêtre de protection, filtrables par statut. La page d'une affaire, **/account/partner/deals/:id**, affiche la description, la chronologie des statuts, la fenêtre de protection et les offres liées. Tant que l'affaire est approuvée et dans sa fenêtre, la remise des affaires enregistrées s'applique aux offres liées. **Marquer comme gagnée** et **Marquer comme perdue** ne fonctionnent que lorsque la fenêtre est ouverte.

## Offres

La page **/account/partner/offers** liste les propositions aux clients avec le numéro de devis, le statut et la dernière mise à jour. **Nouvelle offre** demande un nom et un client. Une ligne peut être ouverte, dupliquée, archivée une fois émise, ou supprimée tant qu'elle est un brouillon.

Le générateur **/account/partner/offers/:id** comporte des sections pour la mise en place, la capacité, les fonctionnalités, la formation, le support, la migration, la reprise, la sécurité, les déblocages et la remise, et `/account/partner/offers/:id/:section` en ouvre une. Les modifications s'enregistrent automatiquement, et une affaire enregistrée est liée dans la section de la remise. **Émettre le devis** fige un instantané, attribue un numéro de devis et met l'offre en lecture seule.

La proposition **/account/partner/offers/:id/proposal** est la vue destinée au client. **Télécharger le PDF** produit le document à envoyer.

## Voir aussi

- [Portail partenaire](/fr/docs/partner-portal)
- [Administration des partenaires](/fr/docs/admin-portal-partners)
