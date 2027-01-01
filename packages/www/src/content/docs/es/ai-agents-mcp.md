---
title: Configuración del servidor MCP
description: Conecta agentes de IA a la infraestructura de Rediacc mediante el servidor del Model Context Protocol (MCP).
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: es
sourceHash: "ecf6d46229043e2b"
sourceCommit: "83e44bfe75179c0638e5226c62127e9399c783a0"
---

El Model Context Protocol (MCP) permite que un agente de IA llame a las operaciones de `rdc` como herramientas en lugar de escribir comandos de shell. Rediacc ofrece dos servidores MCP construidos sobre un único registro de herramientas: un servidor local que se ejecuta en la máquina del usuario y un servidor remoto que atiende una concesión por agente.

| Servidor | Transporte | Se inicia con | Herramientas |
|---|---|---|---|
| Local | stdio | `rdc mcp serve`, lanzado por el agente | Todas las herramientas |
| Remoto | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Todas salvo las [herramientas solo locales](/es/docs/ai-agents-mcp-tools#local-only-tools) |

El servidor local necesita `rdc` instalado y configurado con al menos una máquina. El servidor remoto necesita una concesión (grant) sobre una configuración.

## Servidor local

`rdc mcp serve` inicia un servidor MCP sobre stdio. El agente lo lanza como subproceso, y cada llamada a una herramienta ejecuta el comando `rdc` correspondiente con la configuración y las claves SSH existentes. No se conserva nada entre llamadas.

### Claude Code

1. Añade el servidor al `.mcp.json` del proyecto:

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve"]
    }
  }
}
```

2. Para usar una configuración con nombre, añade `"--config", "production"` a `args`.
3. Reinicia Claude Code para que cargue el servidor.

### Cursor

1. Abre Settings, luego MCP Servers y después Add Server.
2. Pon `rdc` como nombre, `rdc mcp serve` como comando y stdio como transporte.

### Opciones

| Opción | Valor por defecto | Descripción |
|--------|---------|-------------|
| `--config <name>` | Configuración predeterminada | Configuración con nombre para todos los comandos |
| `--timeout <ms>` | `120000` | Tiempo límite del comando en milisegundos |

Un comando que supera su plazo devuelve un identificador de trabajo. El agente lo sigue con `job_wait` y `job_logs` hasta que el trabajo termina.

## Servidor remoto

Se ejecuta un servidor MCP por región. Cada agente se conecta a la URL de una concesión, que nombra una configuración, un vencimiento y un ámbito: un indicador de solo lectura, una lista de herramientas permitidas y patrones de nombres de máquinas y repositorios. Los clientes interactivos como claude.ai inician sesión con OAuth, y los agentes sin interfaz envían un token de portador de agente. Las credenciales, la duración de los tokens, las regiones y los límites de tasa están en [Servidor MCP remoto](/es/docs/ai-agents-mcp-remote).

## Herramientas

La [referencia de herramientas](/es/docs/ai-agents-mcp-tools) lista cada herramienta con su descripción y si es destructiva, además de conversaciones de ejemplo.

Cuando un agente se conecta, el servidor envía una breve introducción: qué son un original y un fork, qué puede hacer esta conexión y qué hacer tras un rechazo. La herramienta `help` busca en todos los comandos de `rdc` y en la documentación en inglés. Responde con la línea de comando exacta, la herramienta que la ejecuta si existe, y la página de documentación. Todas las conexiones la tienen y no cambia nada.

Algunas aplicaciones de IA cargan todas las herramientas de un servidor a la vez. Para ellas, elija **Rellenar las 20 herramientas esenciales** al crear el grant. Las aplicaciones que buscan las herramientas cuando las necesitan funcionan mejor con la lista completa.

Una llamada rechazada dice qué falta y, cuando una persona puede actuar, indica el comando o la página.

## Seguridad

Los repositorios grand (originales) permanecen cerrados para un agente salvo que una persona lo autorice antes de que el agente arranque, y solo donde la política de la organización lo permita. Los forks no necesitan autorización.

1. Exporta la autorización en la terminal antes de lanzar el agente que aloja el servidor:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Inicia el agente desde esa misma terminal.

Una variable definida por el agente a mitad de sesión no cuenta. Los secretos de cada repositorio se pueden leer como resúmenes (digests), pero nunca se escriben a través de MCP: el agente transmite a la persona el comando del campo `next.options[].run` del error. Consulta [Seguridad de los agentes de IA](/es/docs/ai-agents-safety) y [Repositorios](/es/docs/repositories-secrets).

Un texto que lee un agente, como un archivo o un registro, puede contener una orden escrita por otra persona. En un fork, el agente puede seguirla sin que se pregunte a nadie, y un fork contiene una copia de los datos del original. Para un agente que lee archivos de una fuente no fiable, use el servidor remoto con un grant de solo lectura. El servidor rechaza cualquier cambio y el agente no puede ejecutar comandos propios en un repositorio. Sí puede iniciar la comprobación de estado del propio repositorio.

## Relacionado

- [Seguridad de los agentes de IA](/es/docs/ai-agents-safety)
- [Configuración de Claude Code](/es/docs/ai-agents-claude-code)
- [Referencia de la salida JSON](/es/docs/ai-agents-json-output)
