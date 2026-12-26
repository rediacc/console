---
title: Referencia de la salida JSON
description: Referencia del sobre de salida JSON de rdc, los campos de error, las sugerencias de siguiente acción y la salida de simulación.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: es
sourceHash: "baed6a002b65c46c"
sourceCommit: "fd01ba8641972ab26953f275fafdf99881fecf2c"
---

Todos los comandos de `rdc` pueden imprimir su resultado como un único sobre JSON, de modo que un script o un agente de IA analice una estructura fija en lugar de texto. La salida cambia a JSON por sí sola cuando `rdc` se ejecuta sin terminal (por una tubería, en un subshell o lanzado por un agente). Añade `--output json` (o `-o json`) para forzarla.

## Sobre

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

| Campo | Tipo | Descripción |
|-------|------|-------------|
| `success` | boolean | Si el comando se completó |
| `command` | string | Ruta completa del comando, como `repo up` |
| `data` | objeto, array o null | Carga útil si hay éxito, `null` si hay error |
| `errors` | array o null | Objetos de error si hay fallo, `null` si hay éxito |
| `warnings` | string[] | Advertencias no fatales |
| `metrics` | objeto | Metadatos de ejecución, como `duration_ms` |

Para reducir el uso de tokens, limita la carga útil a las claves elegidas con `--fields`:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Errores

Un comando fallido devuelve `success: false`, `data: null` y uno o varios objetos de error.

| Campo | Tipo | Descripción |
|-------|------|-------------|
| `code` | string | Código estable legible por máquinas, como `NOT_FOUND` |
| `message` | string | Descripción legible por personas |
| `retryable` | boolean | Si el mismo comando puede funcionar al reintentarlo |
| `guidance` | string | Pista en texto libre (heredada; es preferible `next`) |
| `next` | objeto | Pista estructurada de siguiente acción, presente solo en errores con una recuperación definida |

Solo `NETWORK_ERROR`, `RATE_LIMITED` y `API_ERROR` admiten reintento, y también `REDIACC_RATE_LIMITED` del servidor MCP alojado, tras los segundos que indica su mensaje. Los errores de autenticación, de recurso no encontrado y de argumento no válido requieren una corrección previa.

### Códigos de las llamadas a herramientas MCP

El resultado de una herramienta MCP lleva el mismo código de error en `structuredContent.code`. Además de los códigos del contrato de la CLI, la capa MCP genera cinco propios, y el servidor alojado añade `REDIACC_RATE_LIMITED`.

| Código | Significado |
|--------|-------------|
| `REDIACC_GRANT_EXPIRED` | La concesión ha caducado. El resultado incluye una `reauthUrl` para obtener una nueva. |
| `REDIACC_GRANT_REVOKED` | La concesión se revocó desde la cuenta. |
| `REDIACC_KEY_ROTATED` | La clave de la configuración se rotó después de crear la concesión, así que hay que volver a autorizarla. |
| `POLICY_DENIED` | La activación voluntaria o el límite de la política de la organización no permite la herramienta. |
| `NEEDS_CONFIRMATION` | La llamada necesita la confirmación del usuario antes de ejecutarse. |
| `REDIACC_RATE_LIMITED` | Más de 60 llamadas por minuto o más de 5 a la vez para una misma concesión. El mensaje indica los segundos de espera. |

Un ejecutor que procesa un comando que modifica la configuración también puede responder `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` o `AUDIT_UNAVAILABLE`, y una sesión que el ejecutor ha perdido responde `EXECUTOR_SESSION_UNKNOWN`. Consulta [Proxy y ejecutor](/es/docs/proxy-and-executor).

### Pistas estructuradas de siguiente acción

En errores como `PRECONDITION_MISMATCH`, `next` lista los comandos exactos que se deben ofrecer al usuario. Un agente transmite `next.options[].run` tal cual y nunca inventa un comando propio.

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

`next.summary` es una decisión en una línea, `next.options[]` contiene las alternativas, y cada opción tiene una `description` y un comando `run`.

### Pista de fallo y comentarios

Tras un comando fallido (cualquier salida distinta de cero salvo un error de uso), `rdc` imprime `Unexpected? rdc feedback report --last` en stderr. En la salida JSON, la misma indicación se añade a `next.options[]`. La pista no aparece en los errores de uso ni en los comandos `rdc feedback` que fallan. Con `REDIACC_FEEDBACK_HINT=0` se desactiva.

`rdc feedback report` imprime exactamente lo que se enviaría. No se envía nada hasta que se pasa `--yes` o una persona lo confirma.

## Simulación

Estos comandos aceptan `--dry-run` e informan de lo que ocurriría con `"dryRun": true` en `data`: `repo up`, `repo down`, `repo delete`, `repo sync upload` y `repo sync download`. Los demás comandos que lo aceptan se listan en `rdc <command> --help`.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## Analizar el sobre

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

## Relacionado

- [Seguridad de los agentes de IA](/es/docs/ai-agents-safety)
- [Plantilla AGENTS.md](/es/docs/agents-md-template)
- [Configuración del servidor MCP](/es/docs/ai-agents-mcp)
- [Servidor MCP remoto](/es/docs/ai-agents-mcp-remote)
