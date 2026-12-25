---
title: Configuration du serveur MCP
description: Connectez des agents IA à l'infrastructure Rediacc grâce au serveur Model Context Protocol (MCP).
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: fr
sourceHash: "9d36d2259deb5662"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

Le Model Context Protocol (MCP) permet à un agent IA d'appeler les opérations `rdc` comme des outils au lieu de saisir des commandes shell. Rediacc propose deux serveurs MCP issus d'un même registre d'outils : un serveur local qui s'exécute sur la machine de l'utilisateur, et un serveur distant qui sert une autorisation par agent.

| Serveur | Transport | Démarre avec | Outils |
|---|---|---|---|
| Local | stdio | `rdc mcp serve`, lancé par l'agent | Tous les outils |
| Distant | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Tous sauf les [outils réservés au local](/fr/docs/ai-agents-mcp-tools#local-only-tools) |

Le serveur local exige que `rdc` soit installé et configuré avec au moins une machine. Le serveur distant exige une autorisation sur une configuration.

## Serveur local

`rdc mcp serve` démarre un serveur MCP sur stdio. L'agent le lance comme sous-processus, et chaque appel d'outil exécute la commande `rdc` correspondante avec la configuration et les clés SSH existantes. Rien n'est conservé entre les appels.

### Claude Code

1. Ajoutez le serveur au fichier `.mcp.json` du projet :

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve"]
    }
  }
}
```

2. Pour utiliser une configuration nommée, ajoutez `"--config", "production"` à `args`.
3. Redémarrez Claude Code pour qu'il charge le serveur.

### Cursor

1. Ouvrez Settings, puis MCP Servers, puis Add Server.
2. Définissez le nom à `rdc`, la commande à `rdc mcp serve` et le transport à stdio.

### Options

| Option | Par défaut | Description |
|--------|---------|-------------|
| `--config <name>` | Configuration par défaut | Configuration nommée pour chaque commande |
| `--timeout <ms>` | `120000` | Autorai d'expiration des commandes en millisecondes |

Une commande qui dépasse son délai renvoie un identifiant de tâche. L'agent la suit avec `job_wait` et `job_logs` jusqu'à la fin de la tâche.

## Serveur distant

Un serveur MCP s'exécute par région. Chaque agent se connecte à l'URL d'une autorisation, qui désigne une configuration, une expiration et une portée : un indicateur de lecture seule, une liste d'outils autorisés, et des motifs de noms de machines et de dépôts. Les clients interactifs comme claude.ai se connectent avec OAuth, et les agents sans interface envoient un token porteur d'agent. Les identifiants, les durées de vie des tokens, les régions et les limites de débit sont décrits dans [Serveur MCP distant](/fr/docs/ai-agents-mcp-remote).

## Outils

La [référence des outils](/fr/docs/ai-agents-mcp-tools) liste chaque outil avec sa description et son caractère destructeur, ainsi que des exemples de conversations.

Lorsqu'un agent se connecte, le serveur envoie une courte introduction : ce que sont un original et un fork, ce que cette connexion peut faire, et que faire après un refus. L'outil `help` cherche dans toutes les commandes `rdc` et dans la documentation anglaise. Il répond avec la ligne de commande exacte, l'outil qui l'exécute s'il existe, et la page de documentation. Chaque connexion en dispose, et il ne modifie rien.

Certaines applications d'IA chargent tous les outils d'un serveur en une fois. Pour celles-ci, choisissez **Remplir les 20 outils essentiels** lors de la création du grant. Les applications qui cherchent les outils au besoin fonctionnent mieux avec la liste complète.

Un appel refusé dit ce qui manque et, lorsqu'une personne peut agir, indique la commande ou la page.

## Sécurité

Les dépôts grand (originaux) restent fermés à un agent tant qu'un humain n'a pas donné son accord avant le démarrage de l'agent, et seulement là où la politique de l'organisation l'autorise. Les forks n'exigent aucun accord.

1. Exportez l'accord dans le terminal avant de lancer l'agent qui héberge le serveur :

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Lancez l'agent depuis ce même terminal.

Une variable définie par l'agent en cours de session ne compte pas. Les secrets de chaque dépôt peuvent être lus sous forme d'empreintes, mais jamais écrits par MCP : l'agent transmet à l'humain la commande indiquée dans le champ `next.options[].run` de l'erreur. Voir [Sécurité des agents IA](/fr/docs/ai-agents-safety) et [Dépôts](/fr/docs/repositories-secrets).

Un texte lu par un agent, comme un fichier ou un journal, peut contenir un ordre écrit par quelqu'un d'autre. Dans un fork, l'agent peut le suivre sans qu'une personne soit consultée, et un fork contient une copie des données de l'original. Pour un agent qui lit des fichiers de source non fiable, utilisez le serveur distant avec un grant en lecture seule. Il refuse toute modification, et l'agent ne peut pas exécuter ses propres commandes dans un dépôt. Il peut lancer le contrôle de santé du dépôt.

## Voir aussi

- [Sécurité des agents IA](/fr/docs/ai-agents-safety)
- [Configuration de Claude Code](/fr/docs/ai-agents-claude-code)
- [Référence de la sortie JSON](/fr/docs/ai-agents-json-output)
