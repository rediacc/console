---
title: Modèle AGENTS.md pour les assistants IA
description: Modèle à copier-coller pour configurer Claude Code, Cursor et d'autres assistants de programmation IA afin qu'ils travaillent avec l'infrastructure Rediacc.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: fr
sourceHash: "de1d804c19fe0d7d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Les assistants de programmation IA inventent des options `rdc` qui n'existent pas et ne savent pas associer un nom de dépôt à une machine sans poser la question. Un court fichier d'instructions règle les deux problèmes. Collez le bloc ci-dessous dans le `CLAUDE.md` du projet, dans `.cursorrules` ou dans le fichier que lit l'outil.

## Modèle

```markdown
# Rediacc Infrastructure

Self-hosted platform. Each machine runs Docker-based repositories with encrypted, isolated environments.

## CLI Tool: rdc

Install: curl -fsSL https://www.rediacc.com/install.sh | bash

### Key Flags
- --output json (or -o json): machine-readable output
- --yes (or -y): skip confirmations
- --quiet (or -q): suppress informational output
- --fields name,status: limit output keys
- Output is JSON automatically when piped (no terminal)

### JSON Envelope
{"success": true, "command": "...", "data": ..., "errors": null, "warnings": [], "metrics": {"duration_ms": N}}
On error: success is false and errors holds {code, message, retryable, guidance}.
Relay errors[].next.options[].run to the user verbatim.

### Common Operations
rdc machine status <machine> -o json
rdc machine status <machine> --containers -o json
rdc machine health <machine> -o json
rdc repo up <repo>@<machine> --yes
rdc repo down <repo>@<machine> --yes
rdc term connect <repo>@<machine>
rdc term connect <machine> -c "command"
rdc repo sync upload <repo>@<machine> --local ./path
rdc repo sync download <repo>@<machine> --local ./path
rdc --help-all

### Rules
- Use --output json when parsing output
- Use --yes in automated workflows
- Use --dry-run before repo up, repo down and repo delete
- Never run rdc config edit; change one field with rdc config field set --current
- Change a grand (production) repository only when the human exported REDIACC_ALLOW_GRAND_REPO
```

## Personnaliser

1. Remplacez `<machine>` et `<repo>` par de vrais noms.
2. Exécutez `rdc repo list` pour lister les dépôts avec leurs machines et leurs GUID.
3. Exécutez `rdc machine status <machine>` pour confirmer qu'une machine est joignable.
4. Exécutez `rdc --help-all` pour voir toutes les commandes.

## Où chaque outil le lit

| Outil | Fichier |
|---|---|
| Claude Code | `CLAUDE.md` à la racine du projet |
| Cursor | `.cursorrules` à la racine du projet |
| Cline | Prompt système ou instructions du projet |
| Windsurf | `.windsurfrules` à la racine du projet |

## Voir aussi

- [Configuration de Claude Code](/fr/docs/ai-agents-claude-code)
- [Référence de la sortie JSON](/fr/docs/ai-agents-json-output)
- [Sécurité des agents IA](/fr/docs/ai-agents-safety)
