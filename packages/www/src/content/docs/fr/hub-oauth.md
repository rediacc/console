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
sourceHash: "730579437467ecf3"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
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

Tout utilisateur qui peut s'authentifier auprès du fournisseur configuré peut ouvrir un environnement. Restreignez l'accès au niveau du fournisseur, par exemple avec une application OAuth dédiée ou une politique de groupe.

## Voir aussi

- [Hub](/fr/docs/hub)
- [Configuration du Hub](/fr/docs/hub-configuration)
- [Exploitation du Hub](/fr/docs/hub-operations)
