---
title: Serveur MCP distant
description: "Connectez claude.ai sans rien installer sur l'ordinateur : serveur MCP distant, connexion, droits d'une autorisation, durée des tokens, régions et limites."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: fr
sourceHash: "027cab492d5d1641"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Pour connecter claude.ai ou une application d'IA similaire, créez une autorisation dans le portail, donnez son URL à l'application et connectez-vous. Il n'y a rien à installer sur l'ordinateur. Le serveur MCP distant permet à un agent d'atteindre une configuration sans que `rdc` soit installé sur la machine de l'agent. Chaque agent se connecte à l'URL d'une autorisation, `https://mcp.<region>.rediacc.cloud/g/<grantId>`. L'autorisation désigne une configuration, une expiration et une portée : un indicateur de lecture seule, une liste d'outils autorisés, et des motifs de noms de machines et de dépôts. Les appels d'outils s'exécutent sur l'exécuteur de l'organisation. L'exécuteur que Rediacc héberge ouvre dans sa mémoire vive les machines et les dépôts de l'autorisation avec leurs secrets, ainsi que la clé SSH et les paramètres de la configuration. Il peut les garder ouverts entre les appels jusqu'à la fin de l'autorisation ([détails](/fr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Connecter un agent

1. Créez une autorisation pour la configuration dans le portail du compte et copiez son URL.
2. Ajoutez l'URL au client MCP.
3. Connectez-vous lorsque le client le demande (OAuth), ou envoyez le token porteur d'agent de l'autorisation.

Les deux formes d'identifiant identifient l'autorisation. L'identifiant d'autorisation dans l'URL ne fait que la nommer.

| Forme | Usage | Envoyée en |
|---|---|---|
| Token d'accès OAuth | Clients interactifs comme claude.ai | `Authorization: Bearer <token>` |
| Token porteur d'agent `rmcp_<grantId>.<secret>` | Agents sans interface | `Authorization: Bearer` ou `x-api-key` |

Un identifiant dans la chaîne de requête est refusé avec un code 400. Un token OAuth absent, expiré ou émis pour une autre autorisation reçoit un code 401 avec un en-tête `WWW-Authenticate` qui pointe vers le document de ressource protégée de l'autorisation, de sorte que le client actualise le token ou se reconnecte. Une autorisation inconnue, un mauvais secret et un token porteur d'une autre autorisation reçoivent tous le même 401 sans détail.

## OAuth

Le serveur est un serveur d'autorisation OAuth 2.1 avec PKCE (S256 uniquement). Les clients s'enregistrent par un Client ID Metadata Document ou par enregistrement dynamique de client. La découverte commence à `/.well-known/oauth-authorization-server` et, pour chaque autorisation, à `/.well-known/oauth-protected-resource/g/<grantId>`.

Le client envoie `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. L'autorisation OAuth n'aboutit que pour l'autorisation que la ressource désigne, et un token ne fonctionne qu'à l'URL de cette autorisation.

| Token | Durée de vie |
|---|---|
| Token d'accès | La plus courte entre 1 heure et le temps restant de l'autorisation |
| Token d'actualisation | La plus courte entre 30 jours et le temps restant de l'autorisation |

Un token ne survit jamais à sa autorisation. Les tokens d'actualisation tournent, et en présenter un deux fois révoque la session OAuth de l'autorisation.

## Portée

Une autorisation ne dessert que la configuration qu'elle désigne. Un appel d'outil qui nomme une autre configuration est refusé avec `REDIACC_GRANT_SCOPE` avant toute exécution. Un utilisateur qui a plusieurs configurations autorise une autorisation par configuration. Un outil hors de la liste autorisée, ou un outil d'écriture sous une autorisation en lecture seule, est absent de la liste des outils et refusé lorsqu'il est appelé.

Un agent autorisé à travailler sur les originaux a tout de même besoin d'un oui pour chaque modification. Il montre à la personne qui a créé l'autorisation un lien et un code, et elle approuve la commande exacte avec sa clé d'accès. Les modifications des copies n'en ont pas besoin.

Supprimer un original demande davantage. En créant l'autorisation, une personne peut cocher que l'agent a le droit de le lui demander. Chaque fois, elle voit alors une page dédiée, confirme avec sa clé d'accès et saisit le nom de l'application. Lors de la suppression, l'application s'arrête aussitôt, et la machine garde son disque au moins sept jours. Jusque-là, `rdc repo undelete` la récupère et `rdc repo up` la démarre ; la page de sa machine dans le portail la montre sous « Supprimées ». Ensuite, seule une sauvegarde le permet, s'il en existe une. Une autorisation sans cette case ne supprime jamais un original, et une organisation peut l'interdire à tous ses membres. Sur un serveur auto-hébergé, cette case n'existe pas et aucun agent connecté ne supprime un original.

## Régions

Un identifiant d'autorisation commence par sa région, par exemple `eu_`. Une requête pour l'autorisation sur le serveur d'une autre région reçoit un code 421 avec la bonne URL :

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Autorisations expirées et limites

Une autorisation expirée, révoquée ou privée de sa clé par une rotation de la clé de configuration répond encore à `initialize` et à la liste des outils. Chaque appel d'outil renvoie alors `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` ou `REDIACC_KEY_ROTATED` avec une `reauthUrl` que l'utilisateur ouvre pour autoriser de nouveau.

Chaque autorisation autorise 60 appels par minute et 5 appels en cours simultanément. Un appel qui dépasse l'une ou l'autre limite renvoie `REDIACC_RATE_LIMITED` avec `retryAfterSeconds`.

## Voir aussi

- [Configuration du serveur MCP](/fr/docs/ai-agents-mcp)
- [Référence des outils](/fr/docs/ai-agents-mcp-tools)
- [Sécurité des agents IA](/fr/docs/ai-agents-safety)
