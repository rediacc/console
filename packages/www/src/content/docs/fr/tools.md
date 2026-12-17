---
title: "Outils"
description: "Synchronisez des fichiers, ouvrez des terminaux, redirigez des ports et connectez VS Code aux machines et aux dépôts par SSH."
category: "Guides"
tags:
  - cli
  - operations
subcategory: cli-tools
order: 9
language: fr
sourceHash: "bb3fdb758215a1a5"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Outils

Quatre commandes couvrent le travail quotidien sur les machines et les dépôts : `repo sync` déplace des fichiers, `term` ouvre des shells, `repo logs` et `repo exec` atteignent les conteneurs, et `vscode` ouvre un éditeur. Toutes passent par SSH et n'ont besoin d'aucun agent sur le serveur. Les mises à jour automatiques de la CLI sont décrites dans [Installation](/fr/docs/installation).

## Synchroniser des fichiers

`repo sync` utilise rsync par SSH. Les chemins distants sont relatifs au montage du dépôt.

```bash
# Directory contents merge into the remote directory
rdc repo sync upload my-app --local ./src --remote /app/src

# Single file with an explicit destination
rdc repo sync upload my-app --local ./config.yml --remote-file /app/conf/config.yml

# Download a directory, or one file into an existing local directory
rdc repo sync download my-app --remote /app/data --local ./data
rdc repo sync download my-app --remote-file /app/conf/config.yml --local ./conf

```

`--local` accepte plusieurs chemins à l'envoi. `--remote` et `--remote-file` s'excluent mutuellement, et `--remote-file` prend exactement un fichier local.

| Option | Description |
|--------|-------------|
| `--dry-run` | Prévisualiser les modifications sans transférer |
| `--mirror` | Supprimer les fichiers en trop à la destination ; sources de type répertoire uniquement |
| `--verify` | Vérifier les sommes de contrôle après le transfert |
| `--exclude <patterns...>` | Ignorer les chemins correspondants |

## Ouvrir un terminal

```bash
rdc term connect server-1
rdc term connect my-app
rdc term connect my-app -c "docker ps"
```

Un nom de machine ouvre un shell sur le serveur. Un nom de dépôt ouvre un shell dans le bac à sable du dépôt, avec `DOCKER_HOST` défini sur le daemon propre du dépôt : `docker ps` ne liste donc que ses conteneurs. `-c` exécute une commande puis quitte.

## Atteindre les conteneurs

```bash
rdc repo logs my-app -c <container> --follow
rdc repo exec my-app -c <container> -- ls -la
rdc repo exec my-app -c <container> -i -- bash
```

Les deux commandes nomment le conteneur avec `-c`. `repo logs` accepte aussi `--lines <n>` et `--timestamps`. `repo exec` accepte `-i` pour garder l'entrée standard ouverte, ce dont un shell a besoin, et `-u <user>`.

L'état des conteneurs d'une machine vient de `rdc machine status server-1 --containers`.

## Rediriger un port

```bash
rdc repo tunnel my-app -c db --port 5432 --local 15432
```

Le tunnel ouvre un port local qui atteint le conteneur. Sans `--port`, la commande détecte le port d'un seul conteneur en marche.

## Utiliser VS Code

Installez l'extension [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh), puis :

```bash
rdc vscode connect my-app
```

La commande trouve VS Code, écrit la configuration SSH et ouvre une fenêtre Remote SSH au chemin du dépôt. Commandes associées :

`rdc vscode list` affiche les connexions qu'elle a créées, `rdc vscode cleanup` les supprime (`--all` pour toutes) et `rdc vscode check` vérifie VS Code et l'extension.

### VS Code dans le navigateur

Sans VS Code local, servez l'éditeur depuis l'intérieur du bac à sable du dépôt et ouvrez-le dans n'importe quel navigateur :

```bash
rdc vscode connect my-app --browser
```

Le serveur d'éditeur est installé une fois sur la machine et s'exécute dans le bac à sable : l'arborescence de fichiers et le terminal voient donc exactement ce que voit le dépôt. Un tunnel SSH et une URL par session ouvrent le navigateur. Le serveur continue de tourner après la fermeture du tunnel : une reconnexion le réutilise. Gérez-le avec `rdc vscode serve status my-app` et `rdc vscode serve stop my-app`.

| Option | Description |
|--------|-------------|
| `--no-open` | Afficher l'URL au lieu d'ouvrir le navigateur |
| `--url-only` | Afficher une seule ligne d'URL pour les scripts et garder le tunnel |
| `--server-provider <id>` | `openvscode` (par défaut) ou `code-server` |
| `--server-archive <file>` | Installer depuis une archive tar déjà présente sur la machine, sans Internet |

## Voir aussi

- [Dépôts](/fr/docs/repositories)
- [La CLI et l'agent serveur](/fr/docs/rdc-vs-renet)
- [Aide-mémoire](/fr/docs/rdc-cheat-sheet)
- [Dépannage](/fr/docs/troubleshooting)
