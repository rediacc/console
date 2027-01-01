---
title: Plantilla AGENTS.md para asistentes de IA
description: Plantilla para copiar y pegar que configura Claude Code, Cursor y otros asistentes de programación con IA para trabajar con la infraestructura de Rediacc.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: es
sourceHash: "de1d804c19fe0d7d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Los asistentes de programación con IA inventan opciones de `rdc` que no existen y no saben asociar el nombre de un repositorio con una máquina sin preguntar. Un archivo breve de instrucciones resuelve ambas cosas. Pega el bloque siguiente en el `CLAUDE.md` del proyecto, en `.cursorrules` o en el archivo que lea la herramienta.

## Plantilla

```markdown
# Rediacc Infrastructure

Self-hosted platform. Each machine runs Docker-based repositories with encrypted, isolated environments.

## CLI Tool: rdc

Install: curl -fsSL https://www.rediacc.com/install.sh | bash

### Key Flags
- --output json (or -o json): machine-readable output
- --yes (or -y): skip confirmations
- --quiet (or -q): suppress informational output
- --fields name,status: limit output keys
- Output is JSON automatically when piped (no terminal)

### JSON Envelope
{"success": true, "command": "...", "data": ..., "errors": null, "warnings": [], "metrics": {"duration_ms": N}}
On error: success is false and errors holds {code, message, retryable, guidance}.
Relay errors[].next.options[].run to the user verbatim.

### Common Operations
rdc machine status <machine> -o json
rdc machine status <machine> --containers -o json
rdc machine health <machine> -o json
rdc repo up <repo>@<machine> --yes
rdc repo down <repo>@<machine> --yes
rdc term connect <repo>@<machine>
rdc term connect <machine> -c "command"
rdc repo sync upload <repo>@<machine> --local ./path
rdc repo sync download <repo>@<machine> --local ./path
rdc --help-all

### Rules
- Use --output json when parsing output
- Use --yes in automated workflows
- Use --dry-run before repo up, repo down and repo delete
- Never run rdc config edit; change one field with rdc config field set --current
- Change a grand (production) repository only when the human exported REDIACC_ALLOW_GRAND_REPO
```

## Personalizar

1. Sustituye `<machine>` y `<repo>` por nombres reales.
2. Ejecuta `rdc repo list` para listar los repositorios con sus máquinas y GUID.
3. Ejecuta `rdc machine status <machine>` para confirmar que se puede acceder a una máquina.
4. Ejecuta `rdc --help-all` para ver todos los comandos.

## Dónde lee cada herramienta el archivo

| Herramienta | Archivo |
|---|---|
| Claude Code | `CLAUDE.md` en la raíz del proyecto |
| Cursor | `.cursorrules` en la raíz del proyecto |
| Cline | Prompt del sistema o instrucciones del proyecto |
| Windsurf | `.windsurfrules` en la raíz del proyecto |

## Relacionado

- [Configuración de Claude Code](/es/docs/ai-agents-claude-code)
- [Referencia de la salida JSON](/es/docs/ai-agents-json-output)
- [Seguridad de los agentes de IA](/es/docs/ai-agents-safety)
