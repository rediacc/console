---
title: "Modèle de sécurité : console, machines et navigateur"
description: "Comment le service de commandes, les passes de machine et le navigateur protègent les secrets, et ce qu'aucune conception ne peut empêcher."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: fr
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Modèle de sécurité : console, machines et navigateur

Cette page couvre ce qui protège une commande exécutée depuis la console web, comment les personnes atteignent les machines et ce que garde le navigateur. Le modèle plus large figure dans [Modèle de sécurité](/fr/docs/security-model).

## Le service de commandes

Le service de commandes exécute les commandes pour la [console web](/fr/docs/web-console) ([Proxy et exécuteur](/fr/docs/proxy-and-executor)).

- Le navigateur vérifie la clé signée du service, épinglée dans l'application web et la CLI, avant de lui sceller quoi que ce soit.
- Ce que le navigateur scelle est lié à la session, à l'organisation et à la cible.
- Les sessions se terminent après 30 minutes d'inactivité et 8 heures au plus.
- Chaque commande et sa sortie voyagent scellées entre le navigateur et le service de commandes : le serveur de comptes placé entre eux ne transporte donc que du texte chiffré.
- [La section suivante](#what-the-hosted-command-service-opens-and-for-how-long) indique ce qu'ouvre le service de commandes hébergé.
- Une machine sans identité d'hôte enregistrée est refusée jusqu'à ce qu'un administrateur l'enregistre une fois : analyser, puis confirmer.

## Ce qu'ouvre le service de commandes hébergé, et pendant combien de temps

Une configuration est stockée chiffrée, en parties séparées. Le navigateur ou `rdc` remet au service de commandes hébergé les clés des parties qu'une opération ouvre, scellées pour ce service. Le service ouvre ces parties dans sa mémoire vive. Tant qu'elles sont ouvertes, elles sont lisibles à l'intérieur du service. Le service de commandes hébergé ne reçoit jamais la clé d'organisation.

| Opération | Ce que le service ouvre | Jusqu'à quand |
|---|---|---|
| Commande sur une machine ou un dépôt | Cette machine ou ce dépôt et ce dont il dépend, avec les identifiants et les secrets des dépôts qui en font partie. Toujours aussi les parties de base : l'entrée du compte, les valeurs par défaut, la clé SSH de la configuration, les paramètres d'infrastructure et la partie d'état (ID de réseau, et elle peut contenir des données de certificats) et la liste des copies que rdc a laissées sur des machines | La commande est terminée, ainsi que tout travail dont elle suit la progression |
| Commande qui ne désigne aucune machine ni aucun dépôt, comme `repo list` sur toutes les machines | Toutes les machines, tous les dépôts avec leurs secrets, les datastores, les clusters, les stratégies de sauvegarde, les jetons des fournisseurs cloud et les parties de base. Pas le jeton DNS Cloudflare ni les clés des fournisseurs d'IA | Comme ci-dessus |
| Commande sur la configuration elle-même, comme `config show` ou `config set` | Toute la configuration, y compris les clés de tous les fournisseurs d'IA. Quelques-unes de ces commandes ouvrent moins. `backup store key set` et `backup store key remove` n'ouvrent que la clé du stockage qu'elles désignent | Comme ci-dessus |
| Chat IA | Toute la configuration avec laquelle le chat fonctionne : clés SSH, identifiants et secrets de tous les dépôts, jetons des fournisseurs cloud et le jeton DNS Cloudflare. Le registre des dépôts supprimés reste dans le navigateur. Il en va de même pour les clés qui peuvent supprimer dans les propres stockages de sauvegarde du client. Parmi les clés des fournisseurs d'IA, seulement celle en cours d'utilisation, et aucune avec un modèle que Rediacc fournit | La réponse est terminée, et tous les travaux et toutes les tâches en arrière-plan qu'elle a lancés sont terminés |
| Test, liste des modèles et saisie vocale d'un fournisseur d'IA | Uniquement ce fournisseur : sa clé, son adresse et ses paramètres | La réponse est terminée |
| Exécution planifiée, fenêtre sans surveillance ou clé de machine | Les machines et les dépôts approuvés et les parties de base. Aucun jeton de fournisseur cloud et aucune clé de fournisseur d'IA | L'exécution est terminée. Une tâche en cours peut continuer après une fenêtre si la personne qui a ouvert la fenêtre le choisit, mais jamais après l'expiration de l'approbation |
| IA connectée par MCP distant | Les machines et les dépôts de l'autorisation avec leurs secrets (tous, si l'autorisation ne fixe aucune limite) et les parties de base. Aucun jeton de fournisseur cloud et aucune clé de fournisseur d'IA | L'autorisation a pris fin, une version plus récente l'a remplacée ou le service s'est mis en veille. Les parties restent ouvertes entre les appels |
| Service de commandes auto-hébergé, ou `rdc` sans `--proxy` | Le service de commandes hébergé n'est pas utilisé et n'ouvre rien. Rediacc ne reçoit ni clés ni secrets lisibles de la configuration | Sans objet |

- Certaines commandes ouvrent plus que la machine, le datastore ou le cluster qu'elles désignent, car elles le comparent au reste de la configuration :
  - Tous les dépôts avec leurs secrets : `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Les dépôts supprimés qui sont encore conservés : `machine prune`, `repo deleted list`, `repo delete --purge-backups`, et `repo undelete`, qui en ramène un
  - Toutes les machines : `cluster create`, `cluster scale`, `cluster destroy`
  - Tous les datastores : `datastore delete`, `config reconcile`, `cluster destroy`
  - Le jeton DNS Cloudflare : `cluster create`, `cluster destroy`, `machine infra push`
- Le service reçoit aussi des clés qui ouvrent la politique de la configuration et de l'organisation, et une qui vérifie quelle étape a été approuvée. Aucune d'elles n'ouvre une autre partie de la configuration.
- Le service ne détient aucune clé permettant d'enregistrer une configuration. Il renvoie chaque modification, et le navigateur ou `rdc` la vérifie et l'enregistre. Une modification faite par MCP distant attend, scellée, qu'une personne l'approuve dans le navigateur.
- Un dépôt créé via le service de commandes hébergé y reçoit sa clé ; le service la renvoie scellée et n'en stocke aucune copie.
- Un chat IA qui attend une approbation ne détient rien, sauf si un travail qu'il a lancé est encore en cours. Une tâche en arrière-plan qui attend conserve la configuration jusqu'à ce qu'elle se termine.
- Le chat d'une équipe n'ouvre pas la configuration partagée de l'organisation, à l'exception du seul fournisseur d'IA que le chat en utilise.
- Après le moment indiqué dans le tableau, plus rien n'utilise les parties ouvertes. La mémoire n'est pas écrasée à ce moment-là.
- Certaines commandes écrivent une clé SSH dans un fichier temporaire pendant qu'elles se connectent, puis suppriment le fichier.
- Aucun conteneur ne sert deux organisations.
- L'approbation d'une exécution planifiée reste scellée sur le serveur de comptes jusqu'à son expiration.
- Avec `--proxy`, `rdc` travaille par l'intermédiaire du service de commandes vers lequel il est dirigé, hébergé ou auto-hébergé.

Cette section porte sur la configuration. La [Politique de confidentialité](/fr/privacy-policy) indique quels chats, résultats de commandes et rapports d'activité Rediacc traite.

## Accès aux machines

Les personnes atteignent les machines avec des passes de machine de courte durée : des certificats SSH valables environ 8 heures, émis sous une autorité que détiennent les administrateurs. Un membre retiré perd l'accès aux machines à l'expiration de sa passe, ou aussitôt par la coupure d'urgence.

## Dans le navigateur

- La clé de l'organisation reste dans un seul worker d'arrière-plan et ne peut pas être exportée.
- Les pages affichent les secrets masqués et révèlent une valeur à la fois, pendant 2 minutes.
- Une politique de sécurité du contenu stricte n'autorise que les scripts provenant de l'origine propre de l'application web.

## Ce qu'aucune conception ne peut empêcher

- Les outils de développement dans le navigateur déverrouillé d'une personne.
- Un script qui s'exécute dans la page pendant qu'elle est déverrouillée.
- Une application web malveillante servie par un serveur non fiable.
- Les extensions de navigateur qui ont accès à la page.

## Voir aussi

- [Modèle de sécurité](/fr/docs/security-model)
- [Console web](/fr/docs/web-console)
- [Proxy et exécuteur](/fr/docs/proxy-and-executor)
