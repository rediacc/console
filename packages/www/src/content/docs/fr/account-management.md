---
title: Gestion des comptes
description: Organisations, membres, rôles et équipes dans Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: fr
sourceHash: "39ff740996bdce8e"
sourceCommit: "b3d6b3f8bfa933a32380980c2750bb31bb002406"
---

# Gestion des comptes

L'inscription d'un compte crée automatiquement une organisation. L'organisation est le conteneur de plus haut niveau pour les machines, les dépôts, les abonnements et les personnes invitées à y travailler. Il y a exactement une organisation par compte, et chaque équipe et chaque ressource en dépend. Les offres, la facturation et les licences sont décrites dans [Abonnement et licences](/fr/docs/subscription-licensing).

![Flux d'inscription](/img/account-registration-flow.svg)

## Organisations

Chaque organisation a un nom unique, qui est par défaut l'e-mail du propriétaire, un abonnement et une équipe par défaut que chaque membre rejoint automatiquement. Les nouveaux comptes démarrent un essai de 14 jours. La région de données choisie à l'inscription est définitive, et le badge de région du portail l'indique. Voir [Régions de données](/fr/docs/data-regions). Les comptes du canal Edge affichent un badge Edge dans la barre latérale. Voir [Canaux de publication](/fr/docs/release-channels).

## Limites du plan

Chaque offre définit les licences flottantes incluses dans un abonnement et les limites qui en découlent. Une licence flottante active une machine à la fois. Voir [Emplacements de machine et clusters](/fr/docs/subscription-licensing-slots) pour savoir comment une machine est comptée.

| Offre | Licences flottantes | Machines par licence | Taille du dépôt (Go) | Configurations par mois | Utilisateurs | Dépôts | CPU par machine | Prix mensuel par licence (USD) |
|---|---|---|---|---|---|---|---|---|
| Licence gratuite | 1 | 1 | 3 | 0 | 1 | 1 | 16 | Gratuit |
| Gratuit | 1 | 1 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 | Gratuit |
| Professional | De 1 à {{limit:PROFESSIONAL.floatingMax}} | 1 | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} | ${{limit:PROFESSIONAL.monthlyPriceUsd}} |
| Business | De 1 à {{limit:BUSINESS.floatingMax}} | 1 | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} | Sans limite | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} | ${{limit:BUSINESS.monthlyPriceUsd}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} et plus | 1 | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} | Sans limite | Sans limite | Sans limite | ${{limit:ENTERPRISE.monthlyPriceUsd}} |

La taille du dépôt et les configurations par mois d'Enterprise sont des valeurs par défaut qu'un devis Enterprise peut relever.

## Membres et rôles

![Hiérarchie des rôles](/img/account-role-hierarchy.svg)

| Rôle | Capacités |
|---|---|
| Propriétaire | Contrôle total : facturation, transfert de propriété, tous les membres et toutes les équipes |
| Administrateur | Inviter et retirer des membres, gérer les équipes, révoquer des tokens d'API |
| Membre | Consulter les données de l'organisation, créer des tokens d'API, utiliser les équipes qui lui sont attribuées |

Seul le propriétaire gère la facturation : souscrire une offre, changer le moyen de paiement, passer à une offre supérieure ou résilier. La résiliation ramène le compte à l'offre Gratuit.

### Inviter un membre

1. Ouvrez **Organisation > Membres** dans le portail.
2. Sélectionnez **Inviter** et saisissez l'e-mail professionnel.
3. Envoyez l'invitation. Elle reste en attente jusqu'à son acceptation.

Les invitations en attente comptent dans la limite d'utilisateurs de l'offre. Retirer un membre révoque aussitôt ses tokens d'API et ses tokens de stockage de configuration.

## Équipes

Les équipes délimitent les ressources au sein d'une organisation. Chaque organisation démarre avec une équipe par défaut.

![Structure des équipes](/img/account-team-structure.svg)

| Rôle dans l'équipe | Capacités |
|---|---|
| Administrateur d'équipe | Ajouter et retirer des membres de l'équipe |
| Membre | Utiliser les ressources de l'équipe |

Les propriétaires et les administrateurs de l'organisation accèdent à toutes les équipes sans en être membres.

## Voir aussi

- [Sécurité du compte et API](/fr/docs/account-security)
- [Abonnement et licences](/fr/docs/subscription-licensing)
- [Certificats de délégation](/fr/docs/license-chain-delegation)
- [Notifications du portail et e-mails](/fr/docs/portal-notifications)
