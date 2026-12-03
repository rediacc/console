---
title: Ventana desatendida y clave de máquina
description: Deja que el agente de Rediacc siga trabajando sin que haya nadie presente, durante una ventana fija o con una clave de máquina permanente, y los riesgos de cada opción.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: es
sourceHash: "a72ea4f03ce4025c"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Por defecto no ocurre nada en las máquinas de un equipo mientras no hay nadie presente. Un administrador del equipo puede permitir que el agente siga trabajando sin supervisión durante una ventana fija, y el propietario de la organización puede optar en su lugar por una clave de máquina permanente. Ambas opciones se aplican solo a las correcciones auto-safe ([Operaciones con agentes](/es/docs/agentic-operations#findings)).

## Abrir una ventana

1. Al desbloquear, un administrador del equipo marca **Let the agent work while no one is here**.
2. Marca primero la casilla de peligro. Empieza sin marcar, y la aceptación se registra con la versión del texto, la hora, el usuario y la organización. Una nueva versión del texto vuelve a preguntar antes del siguiente uso.
3. Elige 8, 12 o 24 horas.

Durante la ventana:

- El ejecutor mantiene la clave de configuración solo en memoria, nunca en disco, hasta que termina la ventana.
- Ejecuta las comprobaciones con el intervalo del equipo y aplica solo correcciones auto-safe.
- Cualquier otra corrección, toda estrategia de aviso y toda decisión que pudiera perder datos esperan como tarjeta de pregunta en el chat automático, y los administradores del equipo reciben un aviso y una alerta.
- El ejecutor informa cada 2 minutos. Una ventana en silencio durante 10 minutos se marca como detenida, se abre un hallazgo de agente detenido, y se alerta al administrador que la abrió y a los administradores del equipo.

## Fin de la ventana

El ejecutor no inicia trabajo nuevo y pide al administrador que abrió la ventana que elija una de dos respuestas. Continue deja terminar la tarea en curso durante un máximo de 2 horas y después elimina el contenedor. Remove now lo elimina de inmediato. En ambos casos se descarta la clave y se conserva el historial de chat del agente.

## Riesgos

Mientras nadie vigila, el agente puede detener un servicio, borrar datos que toca una corrección o aplicar un cambio erróneo. Rediacc usa IA, y la IA puede cometer errores. Los Términos de Rediacc se aplican a todo lo que hace el agente en una ventana.

Los pasos que implican pérdida de datos nunca quedan cubiertos por una ventana, una autorización ni una concesión. Cada uno hace su propia pregunta cuando se ejecuta. El modo permanece desactivado en todas las instalaciones hasta que Rediacc marque como revisado el texto de consentimiento vigente, y hasta entonces la opción aparece deshabilitada con ese motivo.

## La clave de máquina permanente

El propietario de una organización puede optar por una clave guardada en la máquina que desbloquea una copia de la clave de la organización para comprobaciones desatendidas sin ventana. Tiene el mismo límite auto-safe y la misma puerta de revisión.

El texto de peligro es más estricto: hasta que se revoque, la clave de la máquina puede leer todas las configuraciones de la organización. La aceptación se registra por separado, y la clave aparece en una lista con un botón **Revoke**. Una clave robada es una brecha, y se avisa al propietario mediante el aviso de brecha. Actívala solo en una máquina de confianza, tanto física como administrativa.

## Relacionado

- [Operaciones con agentes](/es/docs/agentic-operations)
- [Avisos de seguridad](/es/docs/security-advisories)
- [Modelo de seguridad](/es/docs/security-model)
