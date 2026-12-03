---
title: Administration des contacts, des retours et de la newsletter
description: Comment les administrateurs root examinent les messages de contact, les rapports de retour de la CLI, les abonnés à la newsletter et les téléchargements de lead magnets.
category: Guides
tags:
  - account
subcategory: account
order: 16.2
language: fr
sourceHash: "620f3d489658f3e2"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Administration des contacts, des retours et de la newsletter

Ces pages réservées à root, sous **/account/admin**, rassemblent ce que les visiteurs et les utilisateurs envoient.

## Contact

| Page | Chemin | Usage |
|---|---|---|
| Vue d'ensemble | `/account/admin/contact` | Nombre de soumissions du formulaire de contact : total, sept derniers jours et par sujet |
| Soumissions | `/account/admin/contact/submissions` | Chaque message avec nom, sujet, source et langue. Filtrez par statut (nouveau, lu, répondu, archivé) et par sujet. Définissez un statut ou supprimez un message |

## Retours

Les retours proviennent de la commande `rdc feedback`.

| Page | Chemin | Usage |
|---|---|---|
| Vue d'ensemble | `/account/admin/feedback` | Empreintes distinctes et nombre total d'occurrences, avec un lien vers les rapports |
| Rapports | `/account/admin/feedback/reports` | Rapports regroupés par empreinte avec commande, erreur, occurrences, auteurs, organisations, versions, première et dernière apparition. Modifiez ici le statut d'un groupe. Un groupe corrigé enregistre la version qui l'a corrigé |

## Newsletter

| Page | Chemin | Usage |
|---|---|---|
| Croissance | `/account/admin/newsletter` | Abonnés par source, taux de conversion et téléchargements de lead magnets |
| Abonnés | `/account/admin/newsletter/subscribers` | Abonnés avec source, langue et statut (en attente, confirmé ou désabonné). Filtrez par statut ou par source, et supprimez un abonné |
| Lead magnets | `/account/admin/newsletter/lead-magnets` | Téléchargements des ressources du site protégées par formulaire, avec le lead magnet et la date |

## Voir aussi

- [Portail d'administration](/fr/docs/admin-portal)
- [Administration des partenaires](/fr/docs/admin-portal-partners)
