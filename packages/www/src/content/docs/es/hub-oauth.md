---
title: OAuth del Hub
description: "Conecta el Hub a un proveedor OAuth2 como Nextcloud, Keycloak o GitHub."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: es
sourceHash: "730579437467ecf3"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# OAuth del Hub

El Hub funciona con cualquier proveedor OAuth2 estándar. Los ajustes son variables de entorno en `hub/.env`, junto al servicio Hub. Para la configuración, consulta [Hub](/es/docs/hub).

## Variables

| Variable | Significado | Obligatoria |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | ID de cliente OAuth2 | Sí |
| `HUB_OAUTH_CLIENT_SECRET` | Secreto de cliente OAuth2 | Sí |
| `HUB_OAUTH_AUTHORIZE_URL` | Endpoint de autorización del proveedor | Sí |
| `HUB_OAUTH_TOKEN_URL` | Endpoint de token del proveedor | Sí |
| `HUB_OAUTH_USERINFO_URL` | Endpoint userinfo del proveedor | Sí |
| `HUB_OAUTH_USERINFO_PATH` | Ruta con puntos al nombre de usuario en el JSON de userinfo | Sí |
| `HUB_OAUTH_REDIRECT_URI` | Sustitución de la URL de retorno, se calcula cuando está vacía | No |
| `HUB_OAUTH_SCOPES` | Ámbitos adicionales, separados por espacios | No |
| `HUB_SESSION_SECRET` | Cadena hexadecimal para firmar las cookies de sesión, de 32 bytes o más | Recomendada |

La ruta de userinfo es una ruta separada por puntos dentro de la respuesta JSON. Para `{"ocs":{"data":{"id":"alice"}}}`, usa `ocs.data.id`.

## Ajustes por proveedor

Nextcloud:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://cloud.example.com/apps/oauth2/authorize
HUB_OAUTH_TOKEN_URL=https://cloud.example.com/apps/oauth2/api/v1/token
HUB_OAUTH_USERINFO_URL=https://cloud.example.com/ocs/v2.php/cloud/user?format=json
HUB_OAUTH_USERINFO_PATH=ocs.data.id
```

Keycloak:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://auth.example.com/realms/master/protocol/openid-connect/auth
HUB_OAUTH_TOKEN_URL=https://auth.example.com/realms/master/protocol/openid-connect/token
HUB_OAUTH_USERINFO_URL=https://auth.example.com/realms/master/protocol/openid-connect/userinfo
HUB_OAUTH_USERINFO_PATH=preferred_username
```

GitHub:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://github.com/login/oauth/authorize
HUB_OAUTH_TOKEN_URL=https://github.com/login/oauth/access_token
HUB_OAUTH_USERINFO_URL=https://api.github.com/user
HUB_OAUTH_USERINFO_PATH=login
HUB_OAUTH_SCOPES=read:user
```

Cualquier usuario que pueda autenticarse con el proveedor configurado puede abrir un entorno. Restringe el acceso en el proveedor, por ejemplo con una aplicación OAuth dedicada o una política de grupos.

## Relacionado

- [Hub](/es/docs/hub)
- [Configuración del Hub](/es/docs/hub-configuration)
- [Operaciones del Hub](/es/docs/hub-operations)
