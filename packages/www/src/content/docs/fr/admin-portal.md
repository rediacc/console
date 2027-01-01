---
title: Portail d'administration
description: À quoi servent les pages réservées à root du portail d'administration Rediacc, du tableau de bord et des abonnements aux clients, aux crédits IA et aux factures.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: fr
sourceHash: "7260bc5e08ebd1b7"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Portail d'administration

Le portail d'administration est la partie du portail web réservée à root, sous **/account/admin**. Il s'adresse à l'opérateur d'un serveur de compte : Rediacc pour le service hébergé, ou le root d'un déploiement sur site, qui sert les mêmes pages. Les clients et les partenaires ne le voient jamais. Cette page couvre l'installation, les abonnements et l'administration des clients. L'administration des partenaires et les pages de contact, de retours et de newsletter ont leurs propres pages.

## Installation et abonnements

| Page | Chemin | Usage |
|---|---|---|
| Tableau de bord | `/account/admin` | Clients, abonnements et machines, abonnements par forfait et par statut, et dernières activations de machines. Le premier endroit où vérifier l'état du service |
| Activité | `/account/admin/activity` | Journal des événements de toute l'installation. Filtrez par catégorie, type, ID client et ID d'abonnement, et ouvrez **Voir les détails** pour un événement |
| Abonnements | `/account/admin/subscriptions` | Chaque abonnement avec client, forfait, statut, nombre de machines et expiration. Recherche, filtre, **Voir**, **Créer** et suppression |
| Nouvel abonnement | `/account/admin/subscriptions/new` | Émettez un abonnement à la main : e-mail ou ID du client, type (abonnement ou perpétuel), nombre maximal d'activations et expiration facultative |
| Détail de l'abonnement | `/account/admin/subscriptions/:id` | Forfait, fonctionnalités, limites de ressources, compteurs d'émission mensuels et machines activées avec leur dernier contact. **Modifier** change les limites, **Supprimer** retire l'abonnement |

## Clients et support

La page client, à l'adresse **/account/admin/customers/:id**, affiche les informations d'inscription, le rôle et les abonnements. **Déverrouiller le compte** lève un blocage de connexion. Le paramètre d'audit de la console rend l'historique d'audit d'un client visible à partir d'une date choisie, quelle que soit le forfait.

La page **/account/admin/name-changes** examine les demandes de nom d'affichage des membres. **Approuver** applique le nom immédiatement. **Rejeter** exige une note que le membre voit.

## Crédits IA

La page **/account/admin/ai-credits** contrôle le service Rediacc AI.

1. Utilisez l'interrupteur global pour suspendre ou reprendre l'IA pour toutes les organisations.
2. Pour chaque organisation, consultez le solde et utilisez **Bloquer l'IA** ou **Débloquer l'IA**.
3. Sélectionnez **Accorder des crédits** pour ajouter un lot avec un montant, une référence de paiement et une expiration en mois. Un lot peut être remboursé.

## Factures

La page **/account/admin/invoices** archive les factures de tous les clients, avec le nombre de factures, les factures payées et le chiffre d'affaires. Recherchez par numéro de facture, filtrez par statut (payée, ouverte, annulée ou irrécouvrable) et utilisez **Régénérer le PDF** pour reconstruire un document. La ligne d'une facture ouverte permet d'enregistrer un paiement arrivé à la banque, en totalité ou en partie, avec le jour et la référence bancaire. La ligne d'une facture permet aussi d'enregistrer un remboursement, une fois l'argent envoyé à la banque, avec le montant, le jour et le motif. Si un partenaire a présenté le client, la commission suit d'elle-même. Le motif décide si un agent commercial garde la commission.

La page **/account/admin/contract-notices** liste les résiliations et les rétractations. Chacune compte à partir de sa réception. Associez-la à un compte et exécutez-la, ou répondez au client par écrit. Après une rétractation, la page indique la somme à rendre et la date limite : envoyez-la depuis la banque, puis enregistrez le remboursement sur la facture avec le motif « Rétractation ». Une déclaration arrivée par lettre ou par e-mail se saisit sur la même page.

La carte **Preuve d’acceptation** de la même page retrouve ce qui a été accepté avec une adresse e-mail : les versions des conditions d’utilisation, les e-mails sur de nouvelles conditions et les consentements aux modes sans surveillance, chacun avec sa date. Elle fonctionne aussi après la suppression du compte, car un compte supprimé ne peut être retrouvé que par son adresse. Chaque recherche demande une nouvelle vérification d’identité, et le journal d’activité note qui a cherché, sans l’adresse.

Chaque remboursement crée un avoir, que le client reçoit par e-mail. Un paiement rejeté n’en crée pas, car le prix reste dû. La carte **Ventes aux entreprises de l’UE** liste les ventes pour lesquelles le client doit la TVA, par numéro de TVA, avec la date limite de la liste et un fichier CSV. En dessous figurent les avoirs et les factures annulées de la période.

La carte **Crédits de service** enregistre une restauration avec ses heures, sa cause et une éventuelle exception, puis calcule le crédit. Une personne le confirme. Un crédit compense d’abord les factures en retard, réduit ensuite les prochaines factures de moitié au maximum et n’est jamais versé en argent. Le délai convenu de chaque niveau reste désactivé jusqu’à ce que notre propre test chronométré de ce niveau y soit saisi.

La liste **En retard** montre ce qui reste à payer, les jours de retard et le dernier rappel, avec **Enregistrer un paiement** à côté de chaque facture.

Avec un paiement, vous pouvez noter qui a payé. Si ce n’était pas le client, choisissez une courte raison et le paiement compte tout de suite. L’argent retourne seulement sur le compte d’où il est venu : le formulaire de remboursement l’affiche et vous demande de confirmer, et un autre compte exige une raison. Pour un particulier, le nom et au moins les quatre derniers chiffres du compte sont obligatoires, ou une courte raison si la banque ne les affiche pas. Si une facture a été payée depuis plusieurs comptes, un compte ne reçoit pas plus que ce qui en est venu.

## Pays

La page **Pays** à l'adresse **/account/admin/countries** liste chaque pays et zone avec le forfait gratuit, les forfaits payants pour les entreprises et pour les particuliers, et si des partenaires peuvent y adhérer. Cherchez par nom, ou affichez seulement les lieux fermés, ceux qui ne sont pas encore ouverts ou les commandes en attente. **Détails** montre tout sur un lieu et contient ses actions.

**Exclure un pays** ferme tout, les forfaits payants, ou les forfaits payants pour les particuliers. Choisissez jusqu'à trois raisons que les visiteurs lisent, et ajoutez une note visible des seuls utilisateurs root. Avant l'enregistrement, le formulaire montre les mots publics et combien de commandes en attente, d'offres ouvertes et de contrats en cours sont concernés. Cela compte immédiatement pour les nouvelles commandes, les nouveaux forfaits et les nouveaux comptes. Les contrats en cours ne sont pas touchés. **Rouvrir** rétablit l'état précédent.

**Historique** montre qui a modifié une ligne, quand et comment. Chaque modification peut être annulée. Un lieu fermé par la loi ne s'ouvre qu'avec une raison écrite. Chaque modification demande une nouvelle vérification d'identité. Chaque commande garde l'état de son pays le jour de la commande.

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
