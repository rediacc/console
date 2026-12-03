---
title: "Certificats de délégation"
description: "Règles de validité, limite d'un seul certificat actif et workflow du portail pour les certificats de délégation des installations sur site."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: fr
sourceHash: "5e8e524ab767ac3f"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Certificats de délégation

Un certificat de délégation autorise une installation sur site à signer des licences avec sa propre clé, dans les limites de l'abonnement. Les organisations dont les machines joignent le serveur de comptes de Rediacc n'en ont pas besoin. La page du portail **/account/delegation-certs** est visible de tous les clients, et seules les limites de validité diffèrent selon l'offre.

## Ce que porte un certificat

Le certificat nomme l'abonnement et y intègre les limites de l'offre : machines, taille des dépôts et émissions mensuelles. Il fixe aussi un plafond du nombre total d'émissions, la clé publique du serveur sur site, le point de départ de la chaîne et la fenêtre de validité. Rediacc le signe : il ne peut donc pas être modifié.

## Validité

| Offre | Validité par défaut | Plafond |
|---|---|---|
| Community | 15 jours | 30 jours |
| Professional | 60 jours | 120 jours |
| Business | 90 jours | 180 jours |
| Enterprise | 120 jours | 365 jours |

La valeur par défaut s'applique lorsqu'aucune durée n'est demandée, et le plafond est la durée maximale qui peut être demandée. Le support peut définir une valeur personnalisée sur un abonnement, qui remplace à la fois la valeur par défaut et le plafond, entre 1 et 365 jours. Chaque certificat est aussi plafonné à la date de fin de l'abonnement plus 3 jours de grâce : les abonnements mensuels obtiennent donc des certificats alignés sur le cycle de facturation.

La boîte de dialogue de création affiche un aperçu de la durée effective et indique pourquoi elle a été raccourcie : le plafond de l'offre, une dérogation d'abonnement ou la fin de l'abonnement.

Les installations à renouvellement automatique renouvellent lorsqu'il reste environ un tiers de la validité, jamais plus tard que le seuil configuré.

## Un seul certificat actif

Un abonnement a au plus un certificat actif. Chaque installation applique ses quotas sur son propre registre local : plusieurs certificats multiplieraient donc le quota sans moyen de le réconcilier. Des environnements comme la production, la préproduction et la reprise après sinistre ont besoin d'un abonnement chacun.

Créer un second certificat affiche une boîte de dialogue avec deux choix :

- **Renouveler (recommandé).** Prolonge la chaîne existante. Les licences déjà émises continuent de fonctionner.
- **Révoquer et créer un nouveau.** Démarre une nouvelle chaîne. Les licences émises sous l'ancien certificat cessent d'être vérifiées à la fin de sa validité. À n'utiliser qu'après le passage à une nouvelle installation avec une clé différente, ou après la compromission d'une clé.

La création est limitée à 10 tentatives par période glissante de 24 heures et par abonnement, tentatives échouées comprises. Le portail indique quand réessayer.

## Qui peut faire quoi

| Action | Propriétaire | Administrateur | Membre |
|---|---|---|---|
| Lister, consulter, télécharger | Oui | Oui | Oui |
| Créer, révoquer, créer un token de renouvellement automatique, traiter un renouvellement hors ligne | Oui | Oui | Non |

## Activer le renouvellement automatique

1. Ouvrez **/account/delegation-certs** et sélectionnez **Obtenir un token de renouvellement automatique**.
2. Copiez les valeurs `UPSTREAM_URL` et `UPSTREAM_API_KEY` dans le `.env` sur site.

Le token ne permet que le renouvellement, n'expire jamais et ne peut rien lire ni modifier d'autre. Il ne peut être créé que sur cette page. Les paramètres d'environnement sont décrits dans [Installation sur site](/fr/docs/on-premise).

## Voir aussi

- [Chaîne de licences et délégation](/fr/docs/license-chain)
- [Renouvellement isolé du réseau et audit](/fr/docs/license-chain-air-gapped)
- [Installation sur site](/fr/docs/on-premise)
