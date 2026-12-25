---
title: "Renouvellement isolé du réseau et audit"
description: "Renouvelez un certificat de délégation sans accès sortant, détectez les certificats partagés et configurez l'e-mail pour les serveurs sur site."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: fr
sourceHash: "e0bfa479a963d287"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Renouvellement isolé du réseau et audit

Une installation sur site sans accès HTTPS sortant renouvelle son certificat de délégation au moyen d'un fichier signé déplacé à la main.

## Renouveler un certificat hors ligne

1. Sur la page d'administration sur site, sélectionnez **Télécharger la demande de renouvellement**. Le fichier contient la position locale dans la chaîne et est signé par l'installation.
2. Déplacez le fichier vers une machine ayant accès au portail, par clé USB ou e-mail chiffré.
3. Dans le portail, à **/account/delegation-certs**, sélectionnez **Envoyer la demande de renouvellement** et choisissez le fichier.
4. Téléchargez le nouveau certificat et ramenez-le vers le serveur sur site.
5. Envoyez-le sur la page d'administration sur site.

L'amont refuse une demande qui date de plus de 7 jours, qui a été signée par une autre clé que celle du certificat actif, ou qui n'a aucun certificat actif à renouveler. Une demande refusée pour un écart de chaîne est une divergence détectée (voir ci-dessous). Une demande refusée laisse le certificat actuel en place.

L'installation continue d'émettre des licences pendant le transit du fichier. Lorsque le nouveau certificat est envoyé, l'installation l'accepte s'il se rattache à un point connu du registre local. Un certificat qui est en avance sur la chaîne locale, ou qui la contredit, est rejeté avec `chain-ahead` ou `chain-fork`. Aucun gel des écritures n'est nécessaire.

## Détection de divergence

Deux serveurs qui utilisent un même certificat construisent deux chaînes différentes. Un certificat renouvelé indique la position de chaîne du serveur qui l'a demandé, et un serveur dont la propre chaîne ne correspond pas à cette position le refuse avec `chain-ahead` ou `chain-fork`. L'amont refuse un renouvellement avec `CHAIN_FORK_DETECTED` lorsque la position déclarée contredit une licence qu'il a lui-même émise pour l'abonnement. Il ne voit pas les licences émises par un serveur sur site et ne remarque donc pas chaque certificat partagé.

## Audit sur demande

Il n'y a pas d'audit automatique entre les renouvellements. En cas de doute sur une chaîne, le support de Rediacc peut comparer les positions de chaîne que vous envoyez avec son propre enregistrement. La réponse est valide, ou indique la première séquence où les deux diffèrent.

## Transport des e-mails

Un serveur sur site envoie les e-mails du compte (liens magiques, réinitialisations de mot de passe, avis de sécurité) par l'un de deux transports, choisi au démarrage avec `EMAIL_TRANSPORT`.

| Transport | Paramètres |
|---|---|
| `ses` (par défaut) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Tout serveur SMTP convient, comme Exchange, Postfix, SendGrid ou Mailgun. Les modèles sont identiques d'un transport à l'autre.

## Voir aussi

- [Certificats de délégation](/fr/docs/license-chain-delegation)
- [Chaîne de licences et délégation](/fr/docs/license-chain)
- [Installation sur site](/fr/docs/on-premise)
