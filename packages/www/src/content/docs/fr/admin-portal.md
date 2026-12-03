---
title: Portail d'administration
description: À quoi servent les pages réservées à root du portail d'administration Rediacc, du tableau de bord et des abonnements aux clients, aux crédits IA et aux factures.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: fr
sourceHash: "baa85db010a4abe1"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Portail d'administration

Le portail d'administration est la partie du portail web réservée à root, sous **/account/admin**. Il s'adresse à l'opérateur d'un serveur de comptes : Rediacc pour le service hébergé, ou le root d'un déploiement sur site, qui sert les mêmes pages. Les clients et les partenaires ne le voient jamais. Cette page couvre l'installation, les abonnements et l'administration des clients. L'administration des partenaires et les pages de contact, de retours et de newsletter ont leurs propres pages.

## Installation et abonnements

| Page | Chemin | Usage |
|---|---|---|
| Tableau de bord | `/account/admin` | Clients, abonnements et machines, abonnements par offre et par statut, et dernières activations de machines. Le premier endroit où vérifier l'état du service |
| Activité | `/account/admin/activity` | Journal des événements de toute l'installation. Filtrez par catégorie, type, ID client et ID d'abonnement, et ouvrez **Voir les détails** pour un événement |
| Abonnements | `/account/admin/subscriptions` | Chaque abonnement avec client, offre, statut, nombre de machines et expiration. Recherche, filtre, **Voir**, **Créer** et suppression |
| Nouvel abonnement | `/account/admin/subscriptions/new` | Émettez un abonnement à la main pour une vente conclue hors paiement en ligne : e-mail ou ID du client, type (abonnement, essai ou perpétuel), nombre maximal d'activations et expiration facultative |
| Détail de l'abonnement | `/account/admin/subscriptions/:id` | Offre, fonctionnalités, limites de ressources, compteurs d'émission mensuels et machines activées avec leur dernier contact. **Modifier** change les limites, **Supprimer** retire l'abonnement |

## Clients et support

La page client, à l'adresse **/account/admin/customers/:id**, affiche les informations d'inscription, le rôle et les abonnements. **Déverrouiller le compte** lève un blocage de connexion. Le paramètre d'audit de la console rend l'historique d'audit d'un client visible à partir d'une date choisie, quelle que soit l'offre.

La page **/account/admin/name-changes** examine les demandes de nom d'affichage des membres. **Approuver** applique le nom immédiatement. **Rejeter** exige une note que le membre voit.

## Crédits IA

La page **/account/admin/ai-credits** contrôle le service IA de Rediacc.

1. Utilisez l'interrupteur global pour suspendre ou reprendre l'IA pour toutes les organisations.
2. Pour chaque organisation, consultez le solde et utilisez **Bloquer l'IA** ou **Débloquer l'IA**.
3. Sélectionnez **Accorder des crédits** pour ajouter un lot avec un montant, une référence de paiement et une expiration en mois. Un lot peut être remboursé.

## Factures

La page **/account/admin/invoices** archive les factures de tous les clients, avec le nombre de factures, les factures payées et le chiffre d'affaires. Recherchez par numéro de facture, filtrez par statut (payée, ouverte, annulée ou irrécouvrable) et utilisez **Régénérer le PDF** pour reconstruire un document.

## Tokens d'API root

La page **/account/admin/root-tokens** crée des tokens à portée root pour un agent qui agit en tant que root depuis une adresse IP liée, derrière une session TOTP.

1. Saisissez un nom et une expiration en jours, puis créez le token.
2. Copiez le secret. Il n'est affiché qu'une seule fois.
3. Révoquez un token inutilisé avant d'en créer un autre si la limite de tokens actifs est atteinte.

Le tableau indique l'IP liée, la dernière utilisation et l'expiration, et **Révoquer** met fin à un token.

## Voir aussi

- [Administration des partenaires](/fr/docs/admin-portal-partners)
- [Administration des contacts, des retours et de la newsletter](/fr/docs/admin-portal-inbox)
- [Chaîne de licences et délégation](/fr/docs/license-chain)
- [Installation sur site](/fr/docs/on-premise)
- [Réponse aux incidents de sécurité](/fr/docs/security-incident-response)
- [Stockage de configuration](/fr/docs/config-storage)
