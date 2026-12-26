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
sourceHash: "202e6d7d5c694fd0"
sourceCommit: "1fa326d94e7987ebde181d8b02d517da377a0530"
---

# Modèle de sécurité

Cette page indique ce que protège le stockage de configuration, quelle clé ouvre quoi, comment les commandes dangereuses sont approuvées et ce qui est récupérable. Pour la mise en place, voir [Stockage de configuration](/fr/docs/config-storage) ; pour les sessions et les tokens, voir [Sécurité du compte et API](/fr/docs/account-security).

## La règle

Une clé d'organisation chiffre les configurations de toutes les équipes, ou une clé par équipe lorsque l'[isolation par équipe](/fr/docs/config-storage#team-isolation) est activée. Le serveur ne stocke que du texte chiffré. Il ne détient jamais aucune de ces clés, le secret de déverrouillage d'un membre ni la clé privée d'un membre : il ne peut donc pas déchiffrer une configuration. Le service de commandes hébergé ouvre des parties d'une configuration dans sa mémoire vive pendant qu'il travaille. Pour le chat IA, c'est toute la configuration, mais parmi les clés des fournisseurs d'IA, seulement celle en cours d'utilisation. [Ce qu'il ouvre, et pendant combien de temps](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Qui peut voir quoi

![Hiérarchie des clés](/img/security-key-hierarchy.svg)

![Qui peut voir le contenu d'une configuration](/img/security-who-can-see.svg)

| L'attaquant détient | Voit le contenu des configurations | Pourquoi |
|---|---|---|
| Une copie de la base de données seule | Non | Les données de configuration ne sont pas stockées dans la base de données |
| La base de données et le stockage d'objets | Non | Les couches propres du serveur ne suffisent pas sans la clé de déverrouillage d'un membre |
| Une compromission complète du serveur | Pas à partir des données stockées | Aucune clé d'organisation, aucun secret de déverrouillage ni aucune clé privée ne se trouve sur le serveur. Un serveur qui sert une application web modifiée peut utiliser la clé pendant qu'une configuration est déverrouillée ([Ce qu'aucune conception ne peut empêcher](/fr/docs/security-model-console#what-no-design-can-stop)) |
| L'appareil d'un membre retiré | Ce qui a déjà été récupéré | Le prochain changement de clé ne lui donne rien |
| Un identifiant d'accès d'agent divulgué | Au plus une configuration, comme cet utilisateur | Voir [Modèle de sécurité : agents et politique](/fr/docs/security-model-agents) |

Le serveur voit toujours les métadonnées (ID de configuration, équipes, versions, horodatages, tailles) et peut refuser ou retarder des requêtes et supprimer des configurations. Chaque blob stocké est lié à son magasin, à sa configuration, à son équipe et à sa version : le serveur ne peut donc pas en échanger ou en modifier un sans être détecté, et la CLI refuse une version plus ancienne que celle qu'elle a vue.

## Cloisonnement des clés

![Cloisonnement des clés](/img/security-key-scope.svg)

- Un magasin de configuration et une clé d'organisation par organisation, par défaut. Les équipes relèvent alors d'un contrôle d'accès côté serveur, pas de clés séparées. Avec l'[isolation par équipe](/fr/docs/config-storage#team-isolation), chaque équipe a son propre magasin et sa propre clé.
- Chaque membre a une clé personnelle qui donne accès à la clé d'organisation, et chacun des moyens de déverrouillage du membre, une clé de déverrouillage ou le code de récupération, l'ouvre.
- Chaque configuration a sa propre clé de contenu : une autorisation pour une configuration n'en ouvre aucune autre.
- Un secret de machine enrôle une machine sans interface et agit comme le membre qui l'a créé.

## Approbations et passkeys

Chaque commande dangereuse exige un toucher d'une clé d'approbation, et l'organisation peut autoriser des exceptions limitées dans le temps. Les rôles et les modes sont décrits dans [Modèle de sécurité : approbations, changement de clé et récupération](/fr/docs/security-model-approvals). Chaque membre conserve le code de récupération et une seconde clé de déverrouillage.

## Politique

Une politique d'organisation, restreinte par une politique d'équipe, est le plafond de ce qu'un agent peut faire. Elle est stockée chiffrée, si bien que le serveur ne peut pas la lire. Seuls les propriétaires et les administrateurs (et les administrateurs d'équipe pour leur équipe) l'écrivent, avec la 2FA, une session élevée et une approbation. Les détails figurent dans [Modèle de sécurité : agents et politique](/fr/docs/security-model-agents#policy).

## Agents et MCP distant

Une URL MCP distante désigne une autorisation et ne contient aucune clé. L'identifiant d'accès voyage dans un en-tête, et un identifiant d'accès placé dans l'URL est refusé. Une autorisation expire après 7 jours par défaut. Un identifiant d'accès divulgué agit comme cet utilisateur sur cette seule configuration jusqu'à l'expiration ou la révocation de l'autorisation. Les détails figurent dans [Modèle de sécurité : agents et politique](/fr/docs/security-model-agents#agents-and-remote-mcp).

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
