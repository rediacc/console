---
title: "La CLI et l'agent serveur"
description: "Ce qui s'exécute sur le poste de travail, ce qui s'exécute sur le serveur, et pourquoi le travail courant n'a besoin que de rdc."
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 1
language: fr
sourceHash: "fc35718b4066450d"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# La CLI et l'agent serveur

Rediacc se compose de deux parties. La CLI `rdc` s'exécute sur le poste de travail, et l'agent Rediacc s'exécute sur chaque serveur. Seul `rdc` s'installe à la main. Toute tâche se lance depuis `rdc`.

| | rdc | Agent Rediacc |
|---|-----|-------|
| **S'exécute sur** | Le poste de travail | Chaque serveur |
| **Se connecte via** | SSH | Reçoit le travail de `rdc` |
| **Utilisé par** | Tout le monde | Piloté par `rdc`, rien à faire à la main |
| **Installation** | Installé à la main | Installé et maintenu à jour par `rdc` |

> Le travail quotidien se fait entièrement dans `rdc`.

## Comment les deux parties fonctionnent ensemble

Chaque commande `rdc` fait tout le travail depuis le poste de travail :

1. Lit la configuration locale (`~/.config/rediacc/rediacc.json`)
2. Se connecte au serveur via SSH
3. Met à jour l'agent Rediacc sur le serveur si une version plus récente est nécessaire
4. Exécute l'opération sur le serveur
5. Renvoie le résultat au terminal

Aucune session SSH manuelle ni aucune étape d'installation côté serveur ne font partie du flux de travail.

## Utiliser `rdc` pour le travail courant

Toutes les tâches courantes passent par `rdc` sur le poste de travail :

```bash
# Configurer un nouveau serveur
rdc machine setup server-1

# Créer et démarrer un dépôt
rdc repo create my-app -m server-1 --size 10G
rdc repo up my-app

# Arrêter un dépôt
rdc repo down my-app

# Vérifier la santé de la machine
rdc machine health server-1
```

Consultez le [Démarrage rapide](/fr/docs/quick-start) pour un guide complet.

Pour un shell interactif sur un serveur, `rdc term connect server-1` en ouvre un. Un petit ensemble de commandes pour travailler directement sur le serveur, par exemple pour une récupération d'urgence lorsque le poste de travail ne peut pas se connecter, figure dans la [Référence serveur](/fr/docs/server-reference). Elles nécessitent les privilèges root (`sudo`).

## Expérimental : `rdc ops` (VM locales)

`rdc ops` gère un cluster de VM local sur le poste de travail :

```bash
rdc ops setup              # Installer les prérequis (KVM ou QEMU)
rdc ops up --basic         # Démarrer un cluster minimal
rdc ops status             # Vérifier l'état des VM
rdc ops ssh --vm-id 1  # Se connecter en SSH à la VM bridge
rdc ops ssh --vm-id 1 -c hostname  # Exécuter une commande sur la VM bridge
rdc ops down               # Détruire le cluster
```

> Fonctionne via l'adaptateur local.

Ces commandes s'exécutent localement, pas via SSH. Consultez [VM expérimentales](/fr/docs/experimental-vms) pour la documentation complète.

## Note sur le Rediaccfile

Un `Rediaccfile` démarre et arrête ses services avec `renet compose -- ...`, une commande de l'agent Rediacc. Les fonctions du Rediaccfile s'exécutent sur le serveur, où l'agent est déjà installé : le même fichier fonctionne donc sur chaque machine.

Depuis le poste de travail, démarrez et arrêtez les charges de travail avec `rdc repo up` et `rdc repo down`.
