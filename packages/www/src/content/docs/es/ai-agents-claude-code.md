---
title: Guía de configuración de Claude Code
description: Guía paso a paso para configurar Claude Code y que gestione de forma autónoma la infraestructura de Rediacc.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: es
sourceHash: "3202010b720b586d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Claude Code trabaja con Rediacc a través de la CLI `rdc`. Un archivo de proyecto le da los comandos y las reglas una sola vez, y la CLI reconoce a Claude Code como agente y aplica las [salvaguardas para agentes](/es/docs/ai-agents-safety): los cambios sensibles necesitan `--current`, `rdc config edit` se rechaza y los repositorios grand permanecen cerrados salvo que una persona lo autorice.

## Configuración

1. Instala la CLI: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Copia la [plantilla AGENTS.md](/es/docs/agents-md-template) en la raíz del proyecto como `CLAUDE.md`.
3. Inicia Claude Code en el directorio del proyecto. Lee `CLAUDE.md` al arrancar y lo mantiene como contexto.

Un `CLAUDE.md` mínimo necesita las operaciones habituales y tres reglas:

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## Autorizar de antemano los comandos de solo lectura

Claude Code pide permiso antes de ejecutar `rdc`. Para evitar el aviso en las comprobaciones de solo lectura, permite estos patrones en los ajustes de Claude Code:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Deja `rdc repo up` y `rdc repo delete` fuera de la lista para que Claude Code pregunte siempre.

## Tareas de ejemplo

Comprobar una máquina: pide el estado de `prod-1`. Claude Code ejecuta `rdc machine status prod-1 -o json` y lee la máquina, los repositorios, los contenedores y los servicios.

Desplegar un repositorio:

1. Pide desplegar `mail` en `prod-1`.
2. Claude Code muestra una vista previa con `rdc repo up mail@prod-1 --dry-run -o json`.
3. Tras la aprobación, ejecuta `rdc repo up mail@prod-1 --yes`.

Diagnosticar un contenedor con problemas:

1. Claude Code lista el estado de los contenedores con `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Lee los registros recientes con `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Sincronizar archivos: `rdc repo sync upload mail@prod-1 --local ./config --dry-run` muestra una vista previa, y el mismo comando sin `--dry-run` hace la transferencia.

## Consejos

- Claude Code se ejecuta sin terminal, así que la salida ya es JSON y `-o json` es opcional.
- `rdc --help-all` permite a Claude Code descubrir todos los comandos.
- `--fields` reduce el uso de contexto cuando solo importan algunas claves.
- Cuando falla una precondición, Claude Code transmite al usuario el comando del campo `next.options[].run` del error.

## Relacionado

- [Seguridad de los agentes de IA](/es/docs/ai-agents-safety)
- [Configuración del servidor MCP](/es/docs/ai-agents-mcp)
- [Referencia de la salida JSON](/es/docs/ai-agents-json-output)
