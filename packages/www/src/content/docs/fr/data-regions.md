---
title: "Régions de données"
description: "Où les données du compte sont stockées, ce qui est garanti par région et comment fonctionne la résidence régionale des données."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: fr
sourceHash: "5f34880b7a0065fa"
sourceCommit: "2b5621aa9cf3a073908565597158f5d76ffa6097"
---

# Régions de données

Un compte est créé dans une région de données, et ses données sont conservées dans le stockage de cette région. Le choix est définitif : un compte ne peut pas passer dans une autre région, et aucun chemin de migration n'existe. La région doit suivre l'endroit où les données doivent légalement résider, et non l'endroit où se trouvent les serveurs aujourd'hui.

## Régions

| Région | Domaine | Emplacement |
|---|---|---|
| Europe (UE) | `eu.rediacc.cloud` | Union européenne |
| États-Unis (US) | `us.rediacc.cloud` | Est de l'Amérique du Nord |
| Asie-Pacifique | `asia.rediacc.cloud` | Asie-Pacifique |

L'emplacement est une région Cloudflare, pas une ville de centre de données, et Cloudflare, une entreprise américaine, ne promet aucune ville.

Le produit fonctionne sur les domaines `rediacc.cloud`. La documentation et le site marketing se trouvent sur `www.rediacc.com`, dont le sélecteur de région propose une région d'après la localisation du visiteur à l'inscription, et redirige vers la région du compte à la connexion après un court compte à rebours annulable. Les entreprises qui ont leur propre déploiement utilisent l'option « Client Enterprise ? » du sélecteur. Seul le domaine de l'e-mail est envoyé pour trouver la région, et l'adresse ne sert qu'à préremplir la page de connexion.

## Ce qui reste dans la région

- **Données de compte :** e-mail, nom, organisation, appartenances aux équipes, noms de machines et le journal d'audit. Elles sont lisibles chez Cloudflare.
- **Enregistrements de facturation et d'abonnement :** forfait, activations et émissions de licences.
- **Blobs de configuration chiffrés :** chiffrés côté client, illisibles pour le serveur.
- **Sauvegardes hébergées :** chiffrées avant l'envoi avec des clés détenues par le client.
- **E-mails transactionnels :** réinitialisations de mot de passe, liens magiques et notifications, envoyés depuis un point de terminaison régional. L'Asie-Pacifique utilise le point de terminaison de l'UE.

## Ce qui est global

- **Artefacts de publication de la CLI :** binaires publics sur un CDN mondial.
- **Site marketing et documentation :** servis dans le monde entier depuis des sites périphériques.

## Infrastructure par région

| Composant | UE | US | Asie-Pacifique |
|---|---|---|---|
| Base de données | Indication Europe de l'Est | Indication Est de l'Amérique du Nord | Indication Asie-Pacifique |
| Stockage de configuration, de sauvegarde et d'audit | Juridiction UE (garantie) | Aucune juridiction (au mieux) | Aucune juridiction (au mieux) |
| E-mail | Francfort | Virginie | Francfort |

Dans la région UE, le stockage des configurations, des sauvegardes et du journal d'audit est soumis à une juridiction garantie, que Cloudflare impose comme une restriction stricte. L'emplacement de la base de données et le stockage US et Asie-Pacifique reposent sur des indications de localisation, appliquées au mieux. Cloudflare ne garantit pas qu'ils s'exécutent dans la région indiquée.

Cloudflare reste une entreprise américaine soumise au droit américain. Tous les forfaits avec un compte peuvent aussi exploiter le service de comptes sur leur propre serveur : voir [Installation sur site](/fr/docs/on-premise).

Chaque région a sa propre base de données et son propre stockage, sans requêtes entre régions. Trois flux de données les traversent. Les e-mails pour l'Asie-Pacifique partent du point de terminaison de l'UE. La télémétrie de toutes les régions va vers un point de terminaison dans l'UE. Si une organisation a accepté le texte sur Rediacc AI, ses conversations passent par le réseau mondial de Cloudflare jusqu'à Anthropic. Anthropic peut les traiter aux États-Unis, en Europe, en Asie et en Australie, et stocke les données aux États-Unis. L'[Accord de traitement des données](/fr/data-processing-agreement) donne les détails.

## Chiffrement de la configuration

Les blobs de configuration sont chiffrés côté client avant l'envoi : le serveur ne détient donc que du texte chiffré. Une clé d'organisation chiffre chaque configuration, et chaque membre l'ouvre avec une passkey ou un code de récupération. Le serveur ne détient jamais cette clé. Voir [Stockage de configuration](/fr/docs/config-storage).

## Pour une revue de conformité

- Un compte d'utilisateur existe dans une seule région.
- Chaque région a sa propre base de données et son propre bucket de stockage.
- Rediacc ne stocke la clé d'organisation que sous forme scellée et ne peut pas l'ouvrir. Le service de commandes hébergé reçoit les clés des parties de la configuration qu'il ouvre ([quelles parties, et pendant combien de temps](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Voir aussi

- [Conformité RGPD](/fr/docs/legal-gdpr)
- [Souveraineté des données](/fr/docs/legal-data-sovereignty)
- [Stockage de configuration](/fr/docs/config-storage)
- [Gestion des comptes](/fr/docs/account-management)
