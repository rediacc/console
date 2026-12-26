---
title: Gestion des comptes
description: Organisations, membres, rôles et équipes dans Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: fr
sourceHash: "150de50f3b9d6cab"
sourceCommit: "612c7de65eaa8450b73331c1b75d83ba6e9d26a2"
---

# Gestion des comptes

L'inscription d'un compte crée automatiquement une organisation. L'organisation est le conteneur de plus haut niveau pour les machines, les dépôts, les abonnements et les personnes invitées à y travailler. Il y a exactement une organisation par compte, et chaque équipe et chaque ressource en dépend. Les forfaits, la facturation et les licences sont décrites dans [Abonnement et licences](/fr/docs/subscription-licensing).

![Flux d'inscription](/img/account-registration-flow.svg)

## Organisations

Chaque organisation a un nom unique, qui est par défaut l'e-mail du propriétaire, un abonnement et une équipe par défaut que chaque membre rejoint automatiquement. Les nouveaux comptes démarrent sur le forfait Gratuit. La région de données choisie à l'inscription est définitive, et le badge de région du portail l'indique. Voir [Régions de données](/fr/docs/data-regions).

## Limites du plan

Chaque forfait définit le nombre de licences incluses dans un abonnement et les limites qui en découlent. Une licence couvre jusqu'à 5 machines. Voir [Machines et clusters](/fr/docs/subscription-licensing-slots) pour savoir comment une machine est comptée.

| Forfait | Licences | Machines | Taille du dépôt (Go) | Configurations par mois | Utilisateurs | Dépôts | CPU par machine |
|---|---|---|---|---|---|---|---|
| Licence gratuite | 1 | Sans limite de nombre | 3 | 0 | 1 | 1 | 16 |
| Gratuit | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | De 1 à {{limit:PROFESSIONAL.floatingMax}} | 5 par licence | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} par licence | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | De 1 à {{limit:BUSINESS.floatingMax}} | 5 par licence | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} par licence | Sans limite | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} et plus | 5 par licence | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} par licence | Sans limite | Sans limite | Sans limite |

La taille du dépôt et les configurations par mois d'Enterprise sont des valeurs par défaut qu'un devis Enterprise peut relever.

## Membres et rôles

![Hiérarchie des rôles](/img/account-role-hierarchy.svg)

| Rôle | Capacités |
|---|---|
| Propriétaire | Contrôle total : facturation, transfert de propriété, tous les membres et toutes les équipes |
| Administrateur | Inviter et retirer des membres, gérer les équipes, révoquer des tokens d'API |
| Membre | Consulter les données de l'organisation, créer des tokens d'API, utiliser les équipes qui lui sont attribuées |

Seul le propriétaire gère la facturation : souscrire un forfait, modifier le profil de facturation, passer à un forfait supérieur ou résilier. Un forfait résilié court jusqu'à la fin de la période déjà payée, puis le compte passe au forfait Gratuit. Voir [Résilier et se rétracter](/fr/docs/subscription-licensing#cancelling-and-withdrawing).

### Inviter un membre

1. Ouvrez **Organisation > Membres** dans le portail.
2. Saisissez l'e-mail professionnel sous **Inviter un membre**.
3. Sélectionnez **Envoyer l'invitation**. L'invitation reste en attente jusqu'à son acceptation.

Les invitations en attente comptent dans la limite d'utilisateurs du forfait. Retirer un membre révoque aussitôt ses tokens d'API et ses tokens de stockage de configuration.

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
