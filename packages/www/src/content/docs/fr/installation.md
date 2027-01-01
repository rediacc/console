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
sourceHash: "9f70969f6bd1600f"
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

## Données d'utilisation

`rdc` n'envoie des données d'utilisation, par exemple la commande exécutée, sa durée et son éventuel échec, qu'après l'accord d'une personne. La question est posée une fois dans un terminal, pendant `rdc auth login` ou `rdc config init`. La [Politique de télémétrie](/fr/telemetry-policy) énumère tout. La réponse peut être changée à tout moment :

| Tâche | Commande |
|------|---------|
| Dire non | `rdc telemetry off` |
| Revoir la question et y répondre | `rdc telemetry on` |
| Afficher l'état et sa raison | `rdc telemetry status` |

La réponse vaut pour chaque configuration et chaque commande `rdc` du même compte utilisateur. Elle est enregistrée uniquement sur l'appareil et n'est jamais synchronisée. Une absence de réponse, ou une réponse illisible, compte comme un non : `rdc` n'ouvre alors aucune connexion pour les données d'utilisation. Un script, une tâche CI ou un agent IA n'est jamais interrogé, et `rdc telemetry on` les refuse. Les variables d'environnement `REDIACC_TELEMETRY_DISABLED=1` et `CI` maintiennent les données d'utilisation désactivées même après un oui.

L'agent Rediacc d'un serveur n'envoie des données d'utilisation que si le propriétaire de l'organisation l'a autorisé dans les paramètres de l'organisation du portail. Lorsque `rdc` démarre l'agent, la réponse sur l'appareil doit aussi être oui. La même page désactive les données d'utilisation de tous les ordinateurs de l'organisation et les statistiques de la console hébergée.

L'interrupteur d'un appareil n'agit pas sur :

- Les autres personnes, les autres comptes utilisateur et les autres appareils. Chacun a sa propre réponse.
- Les commandes exécutées dans la console hébergée ou par un proxy. La Politique de télémétrie indique ce qui y est enregistré.
- Le travail déjà en cours. Une tâche sur une machine garde le réglage avec lequel elle a démarré, et une commande en cours peut encore envoyer son dernier profil de performance.

Les sauvegardes planifiées et les autres minuteries d'une machine fonctionnent sans `rdc` et n'envoient aucune donnée d'utilisation.

## Pays fermés

Le droit de l'Union européenne ferme la Russie, la Biélorussie et la Corée du Nord à ce logiciel. Le contrôle porte sur le pays de l'adresse réseau à ce moment-là. Personne n'est interrogé sur sa nationalité et aucun VPN ni Tor n'est recherché.

| Territoire | Téléchargement et mises à jour | Nouveau compte | Licence gratuite | Commande payante |
|------|------|------|------|------|
| Russie, Biélorussie, Corée du Nord | Non | Non | Non | Non |
| Iran, Syrie, Cuba, parties occupées de l'Ukraine | Oui | Oui | Oui | Non |

Un accès fermé répond avec le statut HTTP 451 et un court texte. La documentation et le code source public restent ouverts partout.

Pour un client qui voyage en Russie, en Biélorussie ou en Corée du Nord :

- Les applications en cours continuent. Les licences installées restent valables jusqu'à leur propre date de fin, et les serveurs situés dans d'autres pays renouvellent les leurs comme d'habitude.
- La connexion à un compte existant fonctionne.
- `rdc update` et une licence nouvelle ou renouvelée sont refusés avec un message qui en donne la raison.

Après un refus par erreur, par exemple à cause d'une adresse réseau incorrecte, écrivez à contact@rediacc.com.

## Voir aussi

- [Prérequis](/fr/docs/requirements)
- [Démarrage rapide](/fr/docs/quick-start)
- [Canaux de publication](/fr/docs/release-channels)
- [Outils](/fr/docs/tools)
