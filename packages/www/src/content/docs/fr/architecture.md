---
title: Architecture
description: "Ce que Rediacc apporte à chaque dépôt : la CLI et l'agent serveur, un daemon Docker isolé et un chiffrement par dépôt, et où vit la configuration"
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: fr
sourceHash: "0044f3aacab2aaa9"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Architecture

Rediacc se compose de deux parties qui communiquent par SSH : la CLI `rdc` sur le poste de travail de l'opérateur et l'agent Rediacc sur chaque serveur. Cette page explique comment elles se partagent le travail, quelle isolation reçoit chaque dépôt et où vit la configuration.

## Pile complète

Le trafic passe d'Internet aux dépôts d'un serveur par l'intermédiaire d'un proxy inverse. Chaque dépôt est une unité isolée à part entière :

- **Son propre daemon Docker.** Les conteneurs, images, réseaux et volumes appartiennent à un seul dépôt.
- **Sa propre plage réseau privée.** Chaque service reçoit sa propre adresse, et les conteneurs de dépôts différents ne peuvent pas se joindre.
- **Sa propre clé de chiffrement.** Le dépôt est chiffré au repos, et la clé est conservée dans la configuration du client.

Le proxy inverse (Traefik) découvre les conteneurs en cours d'exécution dans tous les dépôts et leur achemine le trafic public, sans configuration manuelle du proxy. Voir [Réseau](/fr/docs/networking).

## Deux outils

- **rdc** s'exécute sous macOS, Linux ou Windows. Il lit la configuration locale, se connecte aux serveurs par SSH et pilote l'agent Rediacc.
- **L'agent Rediacc** s'exécute sur le serveur avec les privilèges root. Il gère les dépôts chiffrés, leurs daemons Docker, l'orchestration des services et le proxy inverse. `rdc` l'installe et le maintient à jour.

Chaque commande `rdc` fait son travail par SSH, il n'est donc pas nécessaire de se connecter manuellement en SSH. Pour une règle simple sur les deux parties, voir [La CLI et l'agent serveur](/fr/docs/cli-and-server-agent). Pour un cluster de test local, voir [VM expérimentales](/fr/docs/experimental-vms).

## L'utilisateur rediacc

`rdc machine setup` crée un utilisateur système `rediacc` qui possède les fichiers des dépôts et exécute les fonctions du Rediaccfile. Personne ne se connecte avec ce compte. `rdc` se connecte avec l'utilisateur SSH configuré (par exemple `deploy`), et le travail sur les dépôts s'exécute en tant que `rediacc`.

1. L'utilisateur SSH a besoin des privilèges `sudo`.
2. Toutes les données des dépôts appartiennent à `rediacc`, quel que soit l'utilisateur SSH qui les gère.
3. `up()` et `down()` d'un Rediaccfile s'exécutent en tant que `rediacc`.

## Isolation Docker

Lorsqu'un dépôt démarre, il reçoit un daemon Docker dédié :

- Les conteneurs de dépôts différents ne peuvent pas se voir.
- Chaque dépôt a son propre cache d'images, ses propres réseaux et ses propres volumes.
- Le daemon Docker de l'hôte, s'il y en a un, reste séparé.

Les fonctions du Rediaccfile et les shells de dépôt atteignent automatiquement le bon daemon, avec `DOCKER_HOST` déjà positionné. Les données du daemon vivent dans le dépôt chiffré, elles sont donc isolées de l'hôte et des autres dépôts.

Un agent IA qui entre dans un dépôt avec `rdc term connect <repo>` bénéficie de la même isolation : une session `rediacc` sans privilèges, confinée à ce dépôt et à son unique daemon. Le flux de travail fork d'abord donne à chaque tâche son propre fork, de sorte que l'agent ne touche jamais un dépôt grand (de production). Voir [Sécurité et garde-fous des agents IA](/fr/docs/ai-agents-safety).

## Structure de la configuration

Tout l'état de la CLI tient dans un fichier JSON sous `~/.config/rediacc/`, comme `rediacc.json`. La configuration par défaut est créée à la première utilisation, et `rdc config init <name>` en crée une nommée. Le SSH direct n'a besoin d'aucun service externe. La [synchronisation chiffrée de la configuration](/fr/docs/config-storage), facultative, stocke le même fichier par équipe. Ses sections et la modification sûre sont décrites dans [Structure de la configuration](/fr/docs/architecture-config).

## Pour aller plus loin

- [Stockage et chiffrement](/fr/docs/architecture-storage), dépôts chiffrés, backends de stockage et dépôts Kubernetes
- [Structure de la configuration](/fr/docs/architecture-config), le fichier de configuration et la façon de le modifier

## Voir aussi

- [La CLI et l'agent serveur](/fr/docs/cli-and-server-agent)
- [Référence du serveur](/fr/docs/server-reference)
- [Modèle de sécurité](/fr/docs/security-model)
