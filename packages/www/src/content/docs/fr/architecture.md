---
title: Architecture
description: "Comment fonctionne Rediacc : la séparation entre rdc et renet, des daemons Docker isolés par dépôt, et où vit l'état"
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: fr
sourceHash: "1c3bbab113f92902"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Architecture

Rediacc est constitué de deux outils qui communiquent par SSH : `rdc` sur le poste de travail de l'opérateur et `renet` sur chaque serveur. Cette page explique comment ils se partagent le travail, comment les dépôts sont isolés et où vit la configuration.

## Pile complète

Le trafic passe d'Internet à des daemons Docker isolés par l'intermédiaire d'un proxy inverse, chacun reposant sur un stockage chiffré.

![Architecture de la pile complète](/img/arch-full-stack.svg)

Chaque dépôt reçoit son propre daemon Docker, son propre sous-réseau d'adresses de loopback (un /26, soit 64 adresses) et son propre volume BTRFS chiffré avec LUKS. Un serveur de routes découvre les conteneurs en cours d'exécution sur tous les daemons et alimente le routage de Traefik.

## Deux outils

![Architecture à deux outils](/img/arch-two-tool.svg)

- **rdc** s'exécute sous macOS, Linux ou Windows. Il lit la configuration locale, se connecte aux serveurs par SSH et invoque renet.
- **renet** s'exécute sur le serveur avec les privilèges root. Il gère les images disque chiffrées, les daemons Docker, l'orchestration des services et le proxy inverse.

Chaque commande `rdc` devient un appel SSH qui exécute renet sur le serveur, il n'est donc pas nécessaire de se connecter manuellement en SSH. Pour une règle simple sur l'outil à utiliser, voir [rdc et renet](/fr/docs/rdc-vs-renet). Pour un cluster de test local, voir [VM expérimentales](/fr/docs/experimental-vms).

## L'utilisateur rediacc

`rdc machine setup` crée un utilisateur système `rediacc` (UID 7111, shell `/sbin/nologin`) qui possède les fichiers des dépôts et exécute les fonctions du Rediaccfile. Personne ne se connecte avec ce compte. `rdc` se connecte avec l'utilisateur SSH configuré (par exemple `deploy`), et renet exécute le travail sur les dépôts en tant que `rediacc` via `sudo`.

1. L'utilisateur SSH a besoin des privilèges `sudo`.
2. Toutes les données des dépôts appartiennent à `rediacc`, quel que soit l'utilisateur SSH qui les gère.
3. `up()` et `down()` d'un Rediaccfile s'exécutent en tant que `rediacc`.

## Isolation Docker

Lorsqu'un dépôt est monté, renet démarre pour lui un daemon Docker dédié, avec son propre socket nommé d'après l'ID réseau du dépôt :

```
/var/run/rediacc/net-2816/docker-2816.sock
```

- Les conteneurs de dépôts différents ne peuvent pas se voir.
- Chaque dépôt a son propre cache d'images, ses propres réseaux et ses propres volumes.
- Le daemon Docker de l'hôte, s'il y en a un, reste séparé.

Les fonctions du Rediaccfile reçoivent automatiquement `DOCKER_HOST` positionné sur le bon socket. Les données du daemon vivent dans le montage chiffré du dépôt, elles sont donc isolées de l'hôte et des autres dépôts.

Un agent IA qui entre dans un dépôt avec `rdc term connect <repo>` bénéficie de la même isolation : une session `rediacc` sans privilèges dans son propre espace de noms de montage, limitée à ce seul daemon. Le flux de travail fork d'abord ajoute un fork en copie sur écriture par tâche, de sorte que l'agent ne touche jamais un dépôt grand (de production). Voir [Sécurité et garde-fous des agents IA](/fr/docs/ai-agents-safety).

## Structure de la configuration

Tout l'état de la CLI tient dans un fichier JSON sous `~/.config/rediacc/`, comme `rediacc.json`. La configuration par défaut est créée à la première utilisation, et `rdc config init <name>` en crée une nommée. Le SSH direct n'a besoin d'aucun service externe. La [synchronisation chiffrée de la configuration](/fr/docs/config-storage), facultative, stocke le même fichier par équipe. Les champs, les compartiments et la modification sûre sont décrits dans [Structure de la configuration](/fr/docs/architecture-config).

## Pour aller plus loin

- [Stockage et chiffrement](/fr/docs/architecture-storage), dépôts LUKS, backends de stockage et dépôts Kubernetes
- [Structure de la configuration](/fr/docs/architecture-config), le fichier de configuration et la façon de le modifier

## Voir aussi

- [rdc et renet](/fr/docs/rdc-vs-renet)
- [Référence du serveur](/fr/docs/server-reference)
- [Modèle de sécurité](/fr/docs/security-model)
