---
title: "OAuth du Hub"
description: "Connectez le Hub à un fournisseur OAuth2 comme Nextcloud, Keycloak ou GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: fr
sourceHash: "442892003ed3dd89"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# OAuth du Hub

Le Hub fonctionne avec tout fournisseur OAuth2 standard. Les paramètres sont des variables d'environnement dans `hub/.env`, à côté du service Hub. Pour la mise en place, voir [Hub](/fr/docs/hub).

## Variables

| Variable | Signification | Obligatoire |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | ID client OAuth2 | Oui |
| `HUB_OAUTH_CLIENT_SECRET` | Secret client OAuth2 | Oui |
| `HUB_OAUTH_AUTHORIZE_URL` | Point de terminaison d'autorisation du fournisseur | Oui |
| `HUB_OAUTH_TOKEN_URL` | Point de terminaison de token du fournisseur | Oui |
| `HUB_OAUTH_USERINFO_URL` | Point de terminaison userinfo du fournisseur | Oui |
| `HUB_OAUTH_USERINFO_PATH` | Chemin en notation pointée vers le nom d'utilisateur dans le JSON userinfo | Oui |
| `HUB_OAUTH_REDIRECT_URI` | URL de rappel de remplacement, calculée lorsqu'elle est vide | Non |
| `HUB_OAUTH_SCOPES` | Portées supplémentaires, séparées par des espaces | Non |
| `HUB_SESSION_SECRET` | Chaîne hexadécimale pour signer les cookies de session, 32 octets ou plus | Recommandé |
| `HUB_ALLOWED_GROUPS` | Groupes dont les membres peuvent se connecter, séparés par des virgules ; `*` seul pour tout le monde | Oui |
| `HUB_OAUTH_GROUPS_PATH` | Chemin en notation pointée vers les groupes dans le JSON userinfo, par défaut `groups` à côté du nom d'utilisateur | Non |
| `HUB_ADMIN_USERS` | Noms d'utilisateur des administrateurs, séparés par des virgules | Non |

Le chemin userinfo est un chemin en notation pointée dans la réponse JSON. Pour `{"ocs":{"data":{"id":"alice"}}}`, utilisez `ocs.data.id`.

## Paramètres par fournisseur

Nextcloud :

```bash
HUB_OAUTH_AUTHORIZE_URL=https://cloud.example.com/apps/oauth2/authorize
HUB_OAUTH_TOKEN_URL=https://cloud.example.com/apps/oauth2/api/v1/token
HUB_OAUTH_USERINFO_URL=https://cloud.example.com/ocs/v2.php/cloud/user?format=json
HUB_OAUTH_USERINFO_PATH=ocs.data.id
```

Keycloak :

```bash
HUB_OAUTH_AUTHORIZE_URL=https://auth.example.com/realms/master/protocol/openid-connect/auth
HUB_OAUTH_TOKEN_URL=https://auth.example.com/realms/master/protocol/openid-connect/token
HUB_OAUTH_USERINFO_URL=https://auth.example.com/realms/master/protocol/openid-connect/userinfo
HUB_OAUTH_USERINFO_PATH=preferred_username
```

GitHub :

```bash
HUB_OAUTH_AUTHORIZE_URL=https://github.com/login/oauth/authorize
HUB_OAUTH_TOKEN_URL=https://github.com/login/oauth/access_token
HUB_OAUTH_USERINFO_URL=https://api.github.com/user
HUB_OAUTH_USERINFO_PATH=login
HUB_OAUTH_SCOPES=read:user
```

Se connecter auprès du fournisseur ne suffit pas. Le Hub ne laisse entrer un utilisateur que si l'un de ses groupes figure dans `HUB_ALLOWED_GROUPS`. Il lit les groupes dans la réponse userinfo, par défaut dans le champ `groups` à côté du nom d'utilisateur. Sans `HUB_ALLOWED_GROUPS`, toute connexion est refusée. La valeur `*` seule laisse entrer tous ceux qui peuvent se connecter auprès du fournisseur.

GitHub n'envoie aucun groupe dans cette réponse : les noms de groupe ne fonctionnent donc pas avec lui, et `*` laisse entrer n'importe quel compte GitHub. Utilisez un fournisseur qui envoie les groupes lorsque l'accès doit être limité.

Une connexion dure 24 heures au maximum. Elle se termine plus tôt à la déconnexion, avec `sudo renet hub signout <username>` ou `--all`, ou lorsque le Hub redémarre avec des paramètres de connexion modifiés. Aucun autre redémarrage ne déconnecte qui que ce soit.

La suppression d'un utilisateur chez le fournisseur prend effet à la connexion suivante. [Exploitation du Hub](/fr/docs/hub-operations) montre comment mettre fin à l'accès immédiatement.

Définissez d'abord `HUB_ALLOWED_GROUPS` dans `hub/.env`, puis mettez l'agent à jour avec `rdc machine setup <machine>`.

## Voir aussi

- [Hub](/fr/docs/hub)
- [Configuration du Hub](/fr/docs/hub-configuration)
- [Exploitation du Hub](/fr/docs/hub-operations)
