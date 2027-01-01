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
sourceHash: "442892003ed3dd89"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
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
| `HUB_ALLOWED_GROUPS` | Grupos cuyos miembros pueden iniciar sesión, separados por comas; `*` por sí solo para todos | Sí |
| `HUB_OAUTH_GROUPS_PATH` | Ruta con puntos a los grupos en el JSON de userinfo, por defecto `groups` junto al nombre de usuario | No |
| `HUB_ADMIN_USERS` | Nombres de usuario de los administradores, separados por comas | No |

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

Iniciar sesión en el proveedor no basta. El Hub solo deja entrar a un usuario cuando uno de sus grupos está en `HUB_ALLOWED_GROUPS`. Lee los grupos de la respuesta userinfo, por defecto del campo `groups` junto al nombre de usuario. Sin `HUB_ALLOWED_GROUPS` se rechaza todo inicio de sesión. El valor `*` por sí solo deja entrar a todos los que puedan iniciar sesión en el proveedor.

GitHub no envía grupos en esta respuesta, así que los nombres de grupo no funcionan con él, y `*` deja entrar a cualquier cuenta de GitHub. Usa un proveedor que envíe grupos cuando haya que limitar el acceso.

Una sesión dura 24 horas como máximo. Termina antes al cerrar sesión, con `sudo renet hub signout <username>` o `--all`, o cuando el Hub se reinicia con ajustes de inicio de sesión modificados. Ningún otro reinicio cierra la sesión de nadie.

Eliminar un usuario en el proveedor surte efecto en el siguiente inicio de sesión. [Operaciones del Hub](/es/docs/hub-operations) muestra cómo terminar el acceso ahora.

Define primero `HUB_ALLOWED_GROUPS` en `hub/.env` y después actualiza el agente con `rdc machine setup <machine>`.

## Relacionado

- [Hub](/es/docs/hub)
- [Configuración del Hub](/es/docs/hub-configuration)
- [Operaciones del Hub](/es/docs/hub-operations)
