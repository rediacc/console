---
title: Console Web
description: Exécuter toute la CLI rdc depuis le navigateur avec des formulaires, des sélecteurs de ressources, des approbations et l'historique des exécutions
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: fr
sourceHash: "4b1ca8c6ba7c7344"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

# Console Web

La console web est une interface de navigateur au-dessus de toute la CLI `rdc`. Chaque commande de la CLI apparaît dans la console avec un formulaire, une validation, des sélecteurs de ressources et un bouton Exécuter. La console est générée à partir du contrat de la CLI : toute commande de la CLI existe aussi dans la console, et les nouvelles commandes apparaissent automatiquement.

Elle se trouve dans le portail web, à l'adresse `/account/console`.

## Disponibilité

La console web est une fonctionnalité payante. Elle est incluse dans les offres payantes et masquée dans l'offre Community. L'accès dépend aussi du rôle : un administrateur de l'organisation décide qui la voit.

## Lien avec le stockage de configuration

La console lit les ressources (machines, dépôts, etc.) dans le magasin de configuration chiffré et ne les déchiffre que dans le navigateur.

- **Tant qu'elle est verrouillée**, le catalogue complet des commandes, le formulaire de chaque commande et ses paramètres restent consultables.
- **Pour exécuter des commandes et utiliser les sélecteurs**, la configuration est d'abord déverrouillée avec une clé de déverrouillage : une passkey avec PRF ou le code de récupération (voir [Stockage de configuration](/fr/docs/config-storage)).

La clé d'organisation reste dans un worker d'arrière-plan du navigateur et ne peut pas être exportée. Un seul déverrouillage sert tous les onglets ouverts, et un rechargement de la page reste déverrouillé. Les secrets apparaissent masqués, et une seule valeur à la fois est révélée pendant 2 minutes. La configuration se verrouille à la demande, à la déconnexion, ou après la durée d'inactivité choisie par le membre (de 5 minutes à 4 heures, 30 par défaut), plafonnée par l'organisation.

## Sélecteurs de ressources

Une fois déverrouillée, les formulaires de commande remplacent les champs de texte libre par des sélecteurs alimentés par la configuration déchiffrée : machines, dépôts, datastores, stockages, clusters, fournisseurs cloud et stratégies de backup. Certains sélecteurs sont résolus en direct, en exécutant une commande, par exemple les conteneurs d'une machine ou les snapshots d'un datastore.

Les sélecteurs se filtrent entre eux : choisir une machine restreint le sélecteur de dépôts à cette machine. Pour les références de dépôt, un constructeur de référence compose la forme complète `name:tag@machine` à partir de chaque choix. Les sélecteurs sont des suggestions, pas des contraintes, et une valeur saisie à la main est acceptée aussi.

## Exécution des commandes

Le bouton Exécuter envoie la commande au service de commandes, scellée de bout en bout, avec uniquement les secrets dont cette commande a besoin. Le service l'exécute, renvoie la sortie en flux scellé et oublie les secrets à la fin de la commande. Voir [Proxy et Executor](/fr/docs/proxy-and-executor) pour le fonctionnement et la liste des commandes concernées.

Les commandes qui ne font que modifier la configuration (par exemple créer une entrée de machine) ne s'exécutent pas à distance. La console les redirige vers l'éditeur de configuration intégré, où la modification est chiffrée et poussée comme toute autre modification de configuration.

Chaque formulaire affiche aussi la ligne de commande CLI équivalente, ce qui permet de copier tout ce qui a été préparé dans la console directement dans un terminal ou un script.

## Approbations

Une commande dangereuse, c'est-à-dire qui modifie ou supprime des données sur une machine ou un dépôt, nécessite une approbation.

- **Mode sécurisé (par défaut).** La console affiche la commande complète et demande une pression avec la clé d'approbation. L'approbation couvre exactement cette commande, une seule fois.
- **Dangerously allow.** Lorsque l'organisation l'active, un membre l'enclenche pour une durée de 15 minutes à 8 heures. Les commandes dangereuses s'exécutent alors sans pression, une bannière affiche l'heure de fin sur chaque page, et le mode s'arrête plus tôt si la configuration se verrouille.
- **Demande toujours.** Les dépôts grand, la suppression de dépôts entiers et toute commande proposée par une IA demandent une approbation dans tous les modes.

Une clé d'approbation est n'importe quelle passkey ; par défaut, la passkey de déverrouillage approuve aussi. Voir [Stockage de configuration](/fr/docs/config-storage#unlock-keys-and-approval-keys).

## Machines et identité d'hôte

Le service de commandes ne se connecte qu'aux machines dont l'identité d'hôte est enregistrée. Pour une nouvelle machine, un administrateur l'enregistre une fois : la console analyse la clé d'hôte de la machine et affiche son empreinte, que l'administrateur confirme. Une machine dont la clé d'hôte change est refusée tant qu'un administrateur n'a pas confirmé la nouvelle.

## S'orienter

- **Pages de ressources** : les machines, les dépôts et les jobs ont chacun des pages de liste et de détail, avec les commandes pertinentes en actions.
- **Palette de commandes** : Cmd-K (Ctrl-K) mène à n'importe quelle commande ou ressource par son nom.
- **Historique d'exécution** : les exécutions passées sont conservées par session, pour relire la sortie et les relancer avec les mêmes paramètres.

## Voir aussi

- [Stockage de configuration](/fr/docs/config-storage), mise en place et déverrouillage du magasin de configuration chiffré
- [Proxy et Executor](/fr/docs/proxy-and-executor), le modèle d'exécution derrière le bouton Exécuter
- [Modèle de sécurité](/fr/docs/security-model), approbations, service de commandes et ce que protège le navigateur
