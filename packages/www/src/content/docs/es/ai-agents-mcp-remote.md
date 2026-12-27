---
title: Servidor MCP remoto
description: "Conecta claude.ai sin instalar nada en el ordenador: el servidor MCP remoto, el inicio de sesión, qué permite una concesión, duración de tokens, regiones y límites."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: es
sourceHash: "027cab492d5d1641"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Para conectar claude.ai o una aplicación de IA parecida, crea una concesión en el portal, dale a la aplicación su URL e inicia sesión. No hay que instalar nada en el ordenador. El servidor MCP remoto permite que un agente acceda a una configuración sin tener `rdc` instalado en su máquina. Cada agente se conecta a la URL de una concesión (grant), `https://mcp.<region>.rediacc.cloud/g/<grantId>`. La concesión nombra una configuración, un vencimiento y un ámbito: un indicador de solo lectura, una lista de herramientas permitidas y patrones de nombres de máquinas y repositorios. Las llamadas a herramientas se ejecutan en el ejecutor de la organización. El ejecutor que aloja Rediacc abre en su memoria de trabajo las máquinas y los repositorios de la concesión con sus secretos, así como la clave SSH y los ajustes de la configuración. Puede conservarlos abiertos entre llamadas hasta que termine la concesión ([detalles](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Conectar un agente

1. Crea una concesión para la configuración en el portal de la cuenta y copia su URL.
2. Añade la URL al cliente MCP.
3. Inicia sesión cuando el cliente lo pida (OAuth), o envía el token de portador de agente de la concesión.

Ambas formas de credencial identifican la concesión. El identificador de la concesión en la URL solo la nombra.

| Forma | Uso | Se envía como |
|---|---|---|
| Token de acceso OAuth | Clientes interactivos como claude.ai | `Authorization: Bearer <token>` |
| Token de portador de agente `rmcp_<grantId>.<secret>` | Agentes sin interfaz | `Authorization: Bearer` o `x-api-key` |

Una credencial en la cadena de consulta se rechaza con 400. Un token OAuth que falta, ha caducado o se emitió para otra concesión recibe un 401 con una cabecera `WWW-Authenticate` que apunta al documento de recurso protegido de la concesión, de modo que el cliente se renueva o vuelve a iniciar sesión. Una concesión desconocida, un secreto incorrecto y un token de portador de otra concesión reciben todos un mismo 401 sin más detalle.

## OAuth

El servidor es un servidor de autorización OAuth 2.1 con PKCE (solo S256). Los clientes se registran mediante un Client ID Metadata Document o mediante registro dinámico de clientes. El descubrimiento empieza en `/.well-known/oauth-authorization-server` y, por concesión, en `/.well-known/oauth-protected-resource/g/<grantId>`.

El cliente envía `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. La autorización solo se completa para la concesión que nombra el recurso, y un token solo funciona en la URL de esa concesión.

| Token | Duración |
|---|---|
| Token de acceso | El menor de 1 hora y el tiempo que le quede a la concesión |
| Token de refresco | El menor de 30 días y el tiempo que le quede a la concesión |

Un token nunca sobrevive a su concesión. Los tokens de refresco se rotan, y presentar uno dos veces revoca la sesión OAuth de la concesión.

## Ámbito

Una concesión atiende la única configuración que nombra. Una llamada a una herramienta que nombra otra configuración se rechaza con `REDIACC_GRANT_SCOPE` antes de ejecutar nada. Un usuario con varias configuraciones autoriza una concesión por configuración. Una herramienta fuera de la lista permitida, o una herramienta de escritura bajo una concesión de solo lectura, no aparece en la lista de herramientas y se rechaza si se llama.

## Regiones

El identificador de una concesión empieza por su región, como `eu_`. Una petición de la concesión al servidor de otra región se responde con 421 y la URL correcta:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Concesiones caducadas y límites

Una concesión que ha caducado, se ha revocado o ha perdido su clave por una rotación de la clave de configuración sigue respondiendo a `initialize` y a la lista de herramientas. Cada llamada a una herramienta devuelve entonces `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` o `REDIACC_KEY_ROTATED` con una `reauthUrl` que el usuario abre para autorizar de nuevo.

Cada concesión admite 60 llamadas por minuto y 5 llamadas simultáneas. Una llamada que supere cualquiera de los dos límites devuelve `REDIACC_RATE_LIMITED` con `retryAfterSeconds`.

## Relacionado

- [Configuración del servidor MCP](/es/docs/ai-agents-mcp)
- [Referencia de herramientas](/es/docs/ai-agents-mcp-tools)
- [Seguridad de los agentes de IA](/es/docs/ai-agents-safety)
