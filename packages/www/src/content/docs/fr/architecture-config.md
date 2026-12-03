---
title: Structure de la configuration
description: "Le fichier de configuration de la CLI, ce que contient chaque section et comment le modifier en toute sécurité"
category: Concepts
tags:
  - cli
  - configuration
subcategory: architecture
order: 0.2
language: fr
sourceHash: "bd1035f5e4167cbf"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Structure de la configuration

Chaque configuration est un fichier JSON dans `~/.config/rediacc/`. La configuration par défaut est `rediacc.json`, et une configuration nommée utilise son nom comme nom de fichier (`production.json`). Les champs sont regroupés par fonction, et la propriété `schemaVersion` de niveau supérieur (actuellement `3`) permet à la CLI de rejeter les fichiers qu'elle ne comprend pas.

```json
{
  "schemaVersion": 3,
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "version": 47,
  "defaults": { "machine": "prod-1", "universalUser": "rediacc" },
  "credentials": { "ssh": { "privateKey": "...", "publicKey": "...", "knownHosts": "..." } },
  "resources": {
    "machines": { "prod-1": { "ip": "203.0.113.50", "user": "deploy", "port": 22 } },
    "repositories": { "webapp": { "repositoryGuid": "...", "credential": "...", "networkId": 2816 } }
  },
  "encryption": { "mode": "plaintext" }
}
```

## Sections

| Section | Contenu |
|---|---|
| `id`, `version` | Un UUID fixe et un compteur qui augmente à chaque modification, utilisé pour détecter les modifications concurrentes sur le stockage de configuration |
| `defaults` | Valeurs par défaut non sensibles comme `machine`, `language` et `universalUser` |
| `credentials` | La paire de clés SSH et les hôtes connus, et le token d'API DNS |
| `resources.machines` | Détails de connexion SSH pour chaque machine |
| `resources.repositories` | GUID, identifiant de chiffrement et ID réseau de chaque dépôt |
| `resources.backupStrategies` | Planification, mode, rétention et destinations |
| `infra` | Paramètres de certificats et de DNS |
| `encryption.mode` | `plaintext` (par défaut) ou `master-password` |
| `remote` | Présente uniquement lorsque la configuration est synchronisée avec le [stockage de configuration chiffré](/fr/docs/config-storage) |

Avec `master-password`, chaque secret est chiffré individuellement, et une invite n'apparaît que lorsqu'une commande lit un secret, de sorte que `rdc machine list` ne demande jamais rien.

## Modifier en toute sécurité

Préférez la CLI à un éditeur de texte.

```bash
rdc config field set --pointer /resources/machines/prod-1/port --new 2222
rdc config field set --pointer /credentials/cfDnsApiToken --current "$OLD" --new "$NEW"
rdc config edit
rdc config edit --dump
rdc config audit log --since 24h
rdc config audit verify
```

- `config field set` change une seule valeur. Les champs sensibles exigent `--current`, qui prouve que l'ancienne valeur est connue.
- `config edit` ouvre un éditeur masqué pour les humains. `--dump` affiche une copie en lecture seule, sûre pour les scripts et les agents.
- `config audit` liste chaque modification, chaque refus et chaque révélation.

Le fichier contient des clés SSH, des identifiants de dépôts et des tokens, il est donc écrit avec les permissions `0600`. Ne le partagez jamais et ne le validez jamais dans un dépôt. Les champs sensibles sont [masqués par défaut](/fr/docs/ai-agents-safety) et n'apparaissent en clair qu'avec `--reveal` dans un terminal interactif.

## Configurations synchronisées

Une configuration synchronisée n'envoie que du contenu chiffré, et le serveur refuse une écriture qui tente de modifier une valeur sensible sans prouver l'ancienne, ou qui supprime un champ protégé. Voir [Sécurité du stockage de configuration](/fr/docs/config-storage-security) et le [Modèle de sécurité](/fr/docs/security-model).

## Voir aussi

- [Architecture](/fr/docs/architecture)
- [Stockage de configuration](/fr/docs/config-storage)
- [Enrôlement et synchronisation](/fr/docs/config-storage-sync)
