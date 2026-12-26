---
title: Référence de la sortie JSON
description: Référence de l'enveloppe de sortie JSON de rdc, des champs d'erreur, des indications d'action suivante et de la sortie d'exécution à blanc.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: fr
sourceHash: "baed6a002b65c46c"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

Chaque commande `rdc` peut afficher son résultat sous la forme d'une enveloppe JSON, de sorte qu'un script ou un agent IA analyse une structure fixe plutôt que du texte. La sortie passe d'elle-même en JSON lorsque `rdc` s'exécute sans terminal (redirigé, dans un sous-shell ou lancé par un agent). Ajoutez `--output json` (ou `-o json`) pour la forcer.

## Enveloppe

```json
{
  "success": true,
  "command": "machine status",
  "data": { "name": "prod-1" },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 142 }
}
```

| Champ | Type | Description |
|-------|------|-------------|
| `success` | boolean | Indique si la commande s'est terminée |
| `command` | string | Chemin complet de la commande, par exemple `repo up` |
| `data` | object, array ou null | Charge utile en cas de succès, `null` en cas d'erreur |
| `errors` | array ou null | Objets d'erreur en cas d'échec, `null` en cas de succès |
| `warnings` | string[] | Avertissements non bloquants |
| `metrics` | object | Métadonnées d'exécution, comme `duration_ms` |

Pour réduire la consommation de tokens, limitez la charge utile à certaines clés avec `--fields` :

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Erreurs

Une commande en échec renvoie `success: false`, `data: null` et un ou plusieurs objets d'erreur.

| Champ | Type | Description |
|-------|------|-------------|
| `code` | string | Code stable lisible par une machine, comme `NOT_FOUND` |
| `message` | string | Description lisible par un humain |
| `retryable` | boolean | Indique si la même commande peut réussir à une nouvelle tentative |
| `guidance` | string | Indication en texte libre (héritée ; préférez `next`) |
| `next` | object | Indication structurée d'action suivante, présente uniquement pour les erreurs dotées d'une procédure de reprise définie |

Seules `NETWORK_ERROR`, `RATE_LIMITED` et `API_ERROR` peuvent être retentées, ainsi que `REDIACC_RATE_LIMITED` du serveur MCP hébergé, après les secondes que son message indique. Les erreurs d'authentification, d'élément introuvable et d'argument invalide demandent d'abord une correction.

### Codes des appels d'outils MCP

Le résultat d'un outil MCP porte le même code d'erreur dans `structuredContent.code`. En plus des codes du contrat de la CLI, la couche MCP en émet cinq qui lui sont propres, et le serveur hébergé ajoute `REDIACC_RATE_LIMITED`.

| Code | Signification |
|------|---------------|
| `REDIACC_GRANT_EXPIRED` | L'autorisation a expiré. Le résultat contient une `reauthUrl` pour en obtenir une nouvelle. |
| `REDIACC_GRANT_REVOKED` | L'autorisation a été révoquée depuis le compte. |
| `REDIACC_KEY_ROTATED` | La clé de configuration a changé depuis la création de l'autorisation, qui doit donc être autorisée de nouveau. |
| `POLICY_DENIED` | L'activation volontaire ou le plafond de la politique de l'organisation n'autorise pas l'outil. |
| `NEEDS_CONFIRMATION` | L'appel nécessite la confirmation de l'utilisateur avant de s'exécuter. |
| `REDIACC_RATE_LIMITED` | Plus de 60 appels par minute ou plus de 5 appels simultanés pour une même autorisation. Le message indique le nombre de secondes à attendre. |

Un exécuteur qui traite une commande modifiant la configuration peut aussi répondre `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` ou `AUDIT_UNAVAILABLE`, et une session que l'exécuteur a perdue renvoie `EXECUTOR_SESSION_UNKNOWN`. Voir [Proxy et exécuteur](/fr/docs/proxy-and-executor).

### Indications structurées d'action suivante

Pour des erreurs comme `PRECONDITION_MISMATCH`, `next` liste les commandes exactes à proposer à l'utilisateur. Un agent transmet `next.options[].run` tel quel et n'invente jamais sa propre commande.

```json
{
  "errors": [{
    "code": "PRECONDITION_MISMATCH",
    "message": "--current digest mismatch",
    "next": {
      "summary": "Provide the current value or acknowledge rotation.",
      "options": [
        { "description": "Look at the digest of the current value again, then retry with --current -, which reads the value from stdin",
          "run": "rdc repo secret get mail --key STRIPE_KEY" }
      ]
    }
  }]
}
```

`next.summary` est une décision en une ligne, `next.options[]` contient les alternatives, et chaque option a une `description` et une commande `run`.

### Indication d'échec et retour

Après l'échec d'une commande (tout code de sortie non nul, sauf une erreur d'usage), `rdc` affiche `Unexpected? rdc feedback report --last` sur stderr. Dans la sortie JSON, la même indication rejoint `next.options[]`. L'indication est absente pour les erreurs d'usage et pour les commandes `rdc feedback` en échec. Définir `REDIACC_FEEDBACK_HINT=0` la désactive.

`rdc feedback report` affiche exactement ce qui serait envoyé. Rien n'est envoyé tant que `--yes` n'est pas passé ou qu'une personne n'a pas confirmé.

## Exécution à blanc

Ces commandes acceptent `--dry-run` et indiquent ce qui se passerait avec `"dryRun": true` dans `data` : `repo up`, `repo down`, `repo delete`, `repo sync upload` et `repo sync download`. Les autres commandes qui l'acceptent sont listées dans `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Analyser l'enveloppe

```bash
status=$(rdc machine status prod-1 -o json | jq -r '.data.name')
```

```python
import subprocess, json

out = subprocess.run(["rdc", "machine", "status", "prod-1", "-o", "json"],
                     capture_output=True, text=True).stdout
envelope = json.loads(out)
if not envelope["success"]:
    error = envelope["errors"][0]
    print(error["message"], error["retryable"])
```

## Voir aussi

- [Sécurité des agents IA](/fr/docs/ai-agents-safety)
- [Modèle AGENTS.md](/fr/docs/agents-md-template)
- [Configuration du serveur MCP](/fr/docs/ai-agents-mcp)
- [Serveur MCP distant](/fr/docs/ai-agents-mcp-remote)
