---
title: "Installation"
description: "Installez, mettez à jour et restaurez la CLI rdc sous Linux, macOS et Windows."
category: "Guides"
tags:
  - getting-started
  - cli
subcategory: setup
order: 1
language: fr
sourceHash: "0ec3bc74ac89589d"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Installation

`rdc` est le seul outil installé à la main, et il s'exécute sur le poste de travail. L'agent Rediacc sur le serveur est installé par `rdc machine setup`. Choisissez une méthode d'installation ci-dessous, puis vérifiez-la avec `rdc --version`.

## Script d'installation

Linux et macOS :

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
```

Le binaire est placé dans `$HOME/.local/bin`. Ajoutez ce répertoire au `PATH` dans le profil du shell s'il manque.

PowerShell sous Windows :

```powershell
irm https://www.rediacc.com/install.ps1 | iex
```

Le binaire est placé dans `%LOCALAPPDATA%\rediacc\bin`, et l'installateur propose de l'ajouter au `PATH`.

## Gestionnaires de paquets

Tous les dépôts se trouvent sous `releases.rediacc.com/<format>/<channel>/`. Remplacez `stable` par `edge` pour le canal edge.

**APT (Debian, Ubuntu)**

```bash
curl -fsSL https://releases.rediacc.com/apt/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/rediacc.gpg
echo "deb [signed-by=/usr/share/keyrings/rediacc.gpg] https://releases.rediacc.com/apt/stable stable main" | sudo tee /etc/apt/sources.list.d/rediacc.list
sudo apt-get update && sudo apt-get install rediacc-cli
```

**DNF (Fedora, compatibles RHEL)**

```bash
sudo curl -fsSL https://releases.rediacc.com/rpm/stable/rediacc.repo -o /etc/yum.repos.d/rediacc.repo
sudo dnf install rediacc-cli
```

**Zypper (openSUSE Leap 16.0+)**

```bash
sudo zypper addrepo https://releases.rediacc.com/rpm/stable/rediacc.repo
sudo zypper --gpg-auto-import-keys refresh
sudo zypper install rediacc-cli
```

**APK (Alpine)**

```bash
echo "https://releases.rediacc.com/apk/stable" | sudo tee -a /etc/apk/repositories
sudo apk update && sudo apk add --allow-untrusted rediacc-cli
```

**Pacman (Arch)**

```bash
echo "[rediacc]
SigLevel = Optional TrustAll
Server = https://releases.rediacc.com/archlinux/stable/\$arch" | sudo tee -a /etc/pacman.conf
sudo pacman -Sy rediacc-cli
```

**npm** exige Node.js 24.15 ou plus récent :

```bash
npm install -g https://releases.rediacc.com/npm/stable/rediacc-cli-latest.tgz
```

Ces gestionnaires de paquets n'installent que la CLI. Les systèmes d'exploitation serveur sont listés dans [Prérequis](/fr/docs/requirements) ; Rocky et Alma 10 exécutent la CLI mais pas comme serveurs.

## Docker

```bash
docker run --rm ghcr.io/rediacc/rdc:stable --version
alias rdc='docker run --rm -it -v $(pwd):/workspace ghcr.io/rediacc/rdc:stable'
```

Tags : `:stable` (aussi `:latest`), `:edge`, et `:<version>` pour une version figée et immuable.

## Mettre à jour et revenir en arrière

| Tâche | Commande |
|------|---------|
| Mettre à jour | `rdc update` |
| Vérifier sans installer | `rdc update --check-only` |
| Afficher la version, le canal et l'état | `rdc update --status` |
| Revenir à la version précédente | `rdc update --rollback` |

## Canaux de publication

`stable` reçoit une version après sept jours sur `edge` ; `edge` reçoit chaque fusion dans main. Les builds de prévisualisation utilisent un canal `pr-N`. Le canal s'applique de la même façon aux scripts d'installation, aux dépôts de paquets, aux tags Docker et à `rdc update`. Voir [Canaux de publication](/fr/docs/release-channels) pour les compromis.

Les scripts d'installation utilisent `edge` par défaut, ou le canal déjà enregistré dans une configuration existante. Choisissez un autre canal en définissant la variable sur le shell qui exécute le script :

```bash
curl -fsSL https://www.rediacc.com/install.sh | REDIACC_CHANNEL=stable bash
rdc update --channel stable
```

Une CLI installée depuis un site de prévisualisation de pull request est configurée automatiquement pour cette prévisualisation : les mises à jour et les commandes de compte suivent le canal et le serveur `pr-N`.

## Mises à jour du binaire distant

Les commandes qui modifient une machine, comme les déploiements, les sauvegardes et `rdc machine setup`, y installent d'abord l'agent Rediacc correspondant. La mise à jour n'interrompt pas le trafic : les routes continuent de servir avec leur dernière configuration, les connexions existantes ne sont pas affectées et les conteneurs applicatifs ne sont pas touchés. Les commandes en lecture seule ne remplacent jamais l'agent et affichent un avertissement lorsque les versions diffèrent.

Évitez l'actualisation des routes du proxy après une mise à jour avec `--skip-router-restart` ou `REDIACC_SKIP_ROUTER_RESTART=1`.

## Voir aussi

- [Prérequis](/fr/docs/requirements)
- [Démarrage rapide](/fr/docs/quick-start)
- [Canaux de publication](/fr/docs/release-channels)
- [Outils](/fr/docs/tools)
