---
title: "Secrets de dépôt"
description: "Injectez des identifiants de déploiement dans les conteneurs sans les écrire dans l'image du dépôt, et gardez-les hors des forks."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4.3
language: fr
sourceHash: "e76a68871a2026e5"
sourceCommit: "763ba7e1c8a4eadada2d986cd1965b48af26d62d"
---

# Secrets de dépôt

Les secrets par dépôt sont des identifiants de déploiement livrés aux conteneurs sans être écrits dans l'image chiffrée du dépôt. Ils vivent à part des données du dépôt : un fork ne les hérite donc jamais. Un fork démarre avec une table de secrets vide et ne peut pas agir comme le principal de production auprès de services externes.

Les secrets sont en écriture seule. `get` renvoie une empreinte SHA-256, jamais la valeur, aux humains comme aux agents. Une valeur oubliée se retrouve dans un gestionnaire de mots de passe et fait l'objet d'une rotation.

Pour un parcours guidé de la définition, du déploiement, de la vérification et de la rotation, voir le [tutoriel sur la gestion des secrets](/fr/docs/tutorial-managing-secrets).

## Gérer les secrets

```bash
rdc repo secret set my-app --key DB_HOST --value postgres.internal --mode env --current ""
rdc repo secret set my-app --key STRIPE_LIVE_KEY --value - --mode file --current ""
rdc repo secret list my-app
rdc repo secret get my-app --key DB_HOST        # key, mode and digest only
rdc repo secret unset my-app --key STRIPE_LIVE_KEY --current -
```

1. **Définissez** une nouvelle clé avec `--current ""`.
2. **Supprimez** une clé existante avec `--current -` et sa valeur actuelle sur l'entrée standard, comme preuve que vous la connaissez. Pour **écraser** une clé, supprimez-la d'abord, puis définissez la nouvelle valeur.
3. **Faites une rotation** sans connaître la valeur précédente en passant `--rotate-secret` à la place. Elle est auditée comme une rotation. `--current` et `--rotate-secret` s'excluent mutuellement.

`-` lit une valeur sur l'entrée standard, ce qui la garde hors de l'historique du shell et de la liste des processus. Un appel lit une seule valeur, c'est pourquoi un écrasement demande deux commandes. Un secret ne figure jamais sur la ligne de commande. `DB_HOST` ci-dessus est une adresse et non un secret, sa valeur peut donc y figurer.

## Modes de livraison

| Mode | Livraison | À utiliser pour |
|---|---|---|
| `env` | Exporté comme `REDIACC_SECRET_<KEY>`, référencé dans compose comme `${REDIACC_SECRET_<KEY>}` | Les chaînes de connexion que l'application lit déjà dans l'environnement |
| `file` | Écrit dans un fichier en mémoire sur l'hôte, monté via les `secrets:` de compose, lu à `/run/secrets/<name>` | Tout ce qui est sensible. La valeur n'apparaît ni dans `docker inspect` ni dans l'environnement du processus |

Un fichier compose qui utilise les deux :

```yaml
services:
  api:
    image: myapp
    environment:
      DATABASE_HOST: ${REDIACC_SECRET_DB_HOST}
    secrets:
      - stripe_live_key

secrets:
  stripe_live_key:
    file: /var/run/rediacc/net-${REDIACC_NETWORK_ID}/secrets/STRIPE_LIVE_KEY
```

Le nom en minuscules (`stripe_live_key`) est le nom de fichier dans le conteneur. La fin en majuscules du chemin de l'hôte correspond à la `--key` donnée à `secret set`. `renet compose` renseigne `${REDIACC_NETWORK_ID}`.

## Règles d'isolation

- Un chemin `secrets:`, `configs:` ou `env_file:` de compose qui pointe vers le répertoire de secrets d'un autre dépôt est rejeté, et `--unsafe` ne l'outrepasse pas.
- Le bac à sable du Rediaccfile ne peut lire que les secrets de son propre dépôt.
- `rdc repo fork` ne copie pas les secrets. Exécutez `rdc repo secret set` sur le fork pour lui donner les siens.

## Agents

`repo secret list` et `repo secret get` sont disponibles pour les agents IA comme outils MCP et ne renvoient que des noms et des empreintes. `set` et `unset` restent dans la CLI, où les agents rencontrent la même porte `--current` que les humains. Lorsque la porte refuse, l'erreur JSON porte des commandes dans `errors[].next.options[].run`, qu'un agent transmet telles quelles à l'utilisateur. Voir [Sécurité des agents IA](/fr/docs/ai-agents-safety).

## Voir aussi

- [Dépôts](/fr/docs/repositories)
- [Services](/fr/docs/services)
- [Aide-mémoire des commandes](/fr/docs/rdc-cheat-sheet#per-repo-secrets)
