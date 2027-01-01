---
title: Démarrage rapide
description: Installez rdc, ajoutez un serveur et exécutez un service conteneurisé dans un dépôt chiffré.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: fr
sourceHash: "221846a8e7bff970"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Démarrage rapide

Rediacc exécute des environnements de conteneurs chiffrés et isolés sur des serveurs que le client possède. Un dépôt est un fichier chiffré sur le disque ; une fois monté, il devient un dossier avec son propre daemon Docker et ses données d'application. Cette page va d'un poste de travail neuf à un service en marche et à un fork de celui-ci.

Deux outils interviennent. `rdc` est la CLI sur le poste de travail. L'agent Rediacc s'exécute sur le serveur et est installé par `rdc machine setup` : rien n'est donc installé à la main sur le serveur.

## Installer la CLI

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` vérifie la chaîne d'outils et la clé SSH. Windows, les gestionnaires de paquets et Docker sont couverts dans [Installation](/fr/docs/installation) ; les prérequis du serveur figurent dans [Prérequis](/fr/docs/requirements).

## Donner une clé SSH à rdc

Le serveur doit faire confiance à la clé publique du poste de travail.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Ajouter et configurer le serveur

Si vous avez un compte, exécutez `rdc auth login` puis [`rdc vault enable`](/fr/docs/config-storage-sync) avant d'ajouter un serveur. Le portail du compte affiche alors les serveurs et les applications de cet ordinateur.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

La configuration analyse les clés d'hôte, installe l'agent Rediacc et crée le datastore chiffré. Les options sont décrites dans [Configuration d'une machine](/fr/docs/setup).

## Créer et démarrer un dépôt

1. Créez un dépôt de 2 Go. Il est monté et son daemon Docker démarre :

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Listez les modèles et appliquez-en un. Un dépôt a besoin d'un `docker-compose.yml` et d'un `Rediaccfile` avant que quoi que ce soit puisse démarrer :

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Démarrez les services, puis vérifiez l'état :

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` monte le dépôt lorsque c'est nécessaire.

## Travailler dans le dépôt

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code et le terminal s'ouvrent dans le bac à sable du dépôt, où `docker ps` ne liste que les conteneurs de ce dépôt. Le tunnel redirige un port de conteneur vers `localhost`. Le transfert de fichiers et d'autres options figurent dans [Outils](/fr/docs/tools).

## Forker le dépôt

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Un fork est une copie isolée qui partage les données inchangées avec l'original : il est donc prêt en quelques secondes, quelle que soit la taille du dépôt. C'est un endroit sûr pour tester une migration ou une mise à niveau. Supprimer le fork laisse l'original intact.

## Sauvegarder et déplacer

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Les instantanés vont vers le magasin de chunks et exigent un serveur de compte et un dépôt sous licence. `repo push` copie un dépôt vers une autre machine. Voir [Sauvegarde et restauration](/fr/docs/backup-restore) pour les planifications, la rétention et les restaurations.

## Voir aussi

- [Dépôts](/fr/docs/repositories) pour le redimensionnement, le fork et la promotion
- [Services](/fr/docs/services) pour le Rediaccfile
- [Réseau](/fr/docs/networking) pour les domaines et TLS
- [Architecture](/fr/docs/architecture) pour le modèle d'isolation
- [Guide de migration](/fr/docs/migration) pour apporter un projet existant
- [Règles de Rediacc](/fr/docs/rules-of-rediacc) avant le premier déploiement en production
- [Dépannage](/fr/docs/troubleshooting)
