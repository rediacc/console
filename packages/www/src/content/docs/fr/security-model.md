---
title: Modèle de sécurité
description: Qui peut voir quoi dans le stockage de configuration, comment les clés sont cloisonnées, comment les commandes dangereuses sont approuvées, et ce qui est récupérable.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: fr
sourceHash: "935e08f8b95bfc5d"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Modèle de sécurité

Cette page indique ce que protège le stockage de configuration, quelle clé ouvre quoi, comment les commandes dangereuses sont approuvées et ce qui est récupérable. Pour la mise en place, voir [Stockage de configuration](/fr/docs/config-storage) ; pour les sessions et les tokens, voir [Sécurité du compte et API](/fr/docs/account-security).

## La règle

Une clé d'organisation (la CEK) chiffre les configurations de toutes les équipes. Le serveur ne stocke que du texte chiffré. Il ne détient jamais la CEK, le secret de déverrouillage d'un membre ni sa clé privée : il ne peut donc pas déchiffrer une configuration.

## Qui peut voir quoi

![Hiérarchie des clés](/img/security-key-hierarchy.svg)

![Qui peut voir le contenu d'une configuration](/img/security-who-can-see.svg)

| L'attaquant détient | Voit le contenu des configurations | Pourquoi |
|---|---|---|
| Une copie de la base de données seule | Non | Les données de configuration ne sont pas stockées dans la base de données |
| La base de données et le stockage d'objets | Non | Les couches propres du serveur ne suffisent pas sans la clé de déverrouillage d'un membre |
| Une compromission complète du serveur | Non | Aucune CEK, aucun secret de déverrouillage ni aucune clé privée ne se trouve sur le serveur |
| L'appareil d'un membre retiré | Ce qui a déjà été récupéré | Le prochain changement de clé ne lui donne rien |
| Une URL d'agent divulguée | Une configuration, comme cet utilisateur | Voir [Modèle de sécurité : agents et politique](/fr/docs/security-model-agents) |

Le serveur voit toujours les métadonnées (ID de configuration, équipes, versions, horodatages, tailles) et peut refuser, retarder ou supprimer des requêtes. Chaque blob stocké est lié à son magasin, à sa configuration, à son équipe et à sa version : le serveur ne peut donc pas en échanger ou en modifier un sans être détecté, et la CLI refuse une version plus ancienne que celle qu'elle a vue.

## Cloisonnement des clés

![Cloisonnement des clés](/img/security-key-scope.svg)

- Un magasin de configuration et une CEK par organisation. Les équipes relèvent d'un contrôle d'accès côté serveur, pas de clés séparées.
- Chaque membre a une paire de clés personnelle. La CEK y est scellée, et chacune des clés de déverrouillage du membre (passkeys avec PRF, et code de récupération) l'ouvre.
- Chaque configuration a sa propre clé de contenu : une autorisation pour une configuration n'en ouvre aucune autre.
- Un secret de machine enrôle une machine sans interface et agit comme le membre qui l'a créé.

## Approbations et passkeys

Chaque commande dangereuse exige un toucher d'une clé d'approbation, et l'organisation peut autoriser des exceptions limitées dans le temps. Les rôles et les modes sont décrits dans [Modèle de sécurité : approbations, changement de clé et récupération](/fr/docs/security-model-approvals). Chaque membre conserve le code de récupération et une seconde clé de déverrouillage.

## Politique

Une politique d'organisation, restreinte par une politique d'équipe, est le plafond de ce qu'un agent peut faire. C'est un enregistrement scellé distinct que le serveur ne peut pas lire. Seuls les propriétaires et les administrateurs (et les administrateurs d'équipe pour leur équipe) l'écrivent, avec la 2FA, une session élevée et une approbation. Les détails figurent dans [Modèle de sécurité : agents et politique](/fr/docs/security-model-agents#policy).

## Agents et MCP distant

Une URL MCP distante porte la clé d'une seule configuration et expire après 7 jours par défaut. Une URL divulguée agit comme cet utilisateur sur cette seule configuration jusqu'à son expiration ou sa révocation. Les détails figurent dans [Modèle de sécurité : agents et politique](/fr/docs/security-model-agents#agents-and-remote-mcp).

## Changement de clé

Changer la clé de l'organisation rechiffre chaque configuration, et les membres retirés ne reçoivent rien ([détails](/fr/docs/security-model-approvals#key-change)).

## Ce qui est récupérable

Un appareil perdu ou des clés de déverrouillage perdues sont récupérables par la seconde clé de déverrouillage ou le kit de récupération. Un membre qui perd tout est ajouté de nouveau par un propriétaire ou un administrateur. Si le dernier détenteur de clés perd tout, rien n'est récupérable. Voir [la récupération](/fr/docs/security-model-approvals#what-is-recoverable).

## Voir aussi

- [Modèle de sécurité : agents et politique](/fr/docs/security-model-agents)
- [Modèle de sécurité : approbations, changement de clé et récupération](/fr/docs/security-model-approvals)
- [Modèle de sécurité : console et navigateur](/fr/docs/security-model-console)
- [Stockage de configuration](/fr/docs/config-storage)
- [Sécurité du compte et API](/fr/docs/account-security)
