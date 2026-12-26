---
title: Guide de configuration de Claude Code
description: Guide pas à pas pour configurer Claude Code afin de gérer de façon autonome l'infrastructure Rediacc.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: fr
sourceHash: "3202010b720b586d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Claude Code fonctionne avec Rediacc par l'intermédiaire de la CLI `rdc`. Un fichier de projet lui donne une fois pour toutes les commandes et les règles, et la CLI reconnaît Claude Code comme un agent et applique les [garde-fous des agents](/fr/docs/ai-agents-safety) : les modifications sensibles exigent `--current`, `rdc config edit` est refusé, et les dépôts grand restent fermés tant qu'un humain n'a pas donné son accord.

## Configuration

1. Installez la CLI : `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Copiez le [modèle AGENTS.md](/fr/docs/agents-md-template) à la racine du projet sous le nom `CLAUDE.md`.
3. Lancez Claude Code dans le répertoire du projet. Il lit `CLAUDE.md` au démarrage et le garde en contexte.

Un `CLAUDE.md` minimal contient les opérations courantes et trois règles :

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## Autoriser à l'avance les commandes en lecture seule

Claude Code demande une autorisation avant d'exécuter `rdc`. Pour éviter la demande pour les vérifications en lecture seule, autorisez ces motifs dans les paramètres de Claude Code :

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Ne listez ni `rdc repo up` ni `rdc repo delete`, afin que Claude Code demande à chaque fois.

## Exemples de tâches

Vérifier une machine : demandez l'état de `prod-1`. Claude Code exécute `rdc machine status prod-1 -o json` et lit la machine, les dépôts, les conteneurs et les services.

Déployer un dépôt :

1. Demandez de déployer `mail` sur `prod-1`.
2. Claude Code fait un aperçu avec `rdc repo up mail@prod-1 --dry-run -o json`.
3. Après approbation, il exécute `rdc repo up mail@prod-1 --yes`.

Diagnostiquer un conteneur en mauvaise santé :

1. Claude Code liste l'état des conteneurs avec `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Il lit les journaux récents avec `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Synchroniser des fichiers : `rdc repo sync upload mail@prod-1 --local ./config --dry-run` fait un aperçu, et la même commande sans `--dry-run` effectue le transfert.

## Conseils

- Claude Code s'exécute sans terminal, la sortie est donc déjà en JSON et `-o json` est facultatif.
- `rdc --help-all` permet à Claude Code de découvrir toutes les commandes.
- `--fields` limite l'usage du contexte lorsque seules quelques clés comptent.
- Lorsqu'une précondition échoue, Claude Code transmet à l'utilisateur la commande indiquée dans le champ `next.options[].run` de l'erreur.

## Voir aussi

- [Sécurité des agents IA](/fr/docs/ai-agents-safety)
- [Configuration du serveur MCP](/fr/docs/ai-agents-mcp)
- [Référence de la sortie JSON](/fr/docs/ai-agents-json-output)
