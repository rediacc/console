---
title: Ventana desatendida y clave de máquina
description: Deja que el agente de Rediacc siga trabajando sin que haya nadie presente, durante una ventana fija o con una clave de máquina, y los riesgos de cada opción.
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: es
sourceHash: "a90549edbe4dcd1a"
sourceCommit: "ad1f34d80f1620aa8fa9c49de96d59e6d4c5e49d"
---

Por defecto no ocurre nada en las máquinas de un equipo mientras no hay nadie presente. Un administrador del equipo puede permitir que el agente siga trabajando sin supervisión durante una ventana fija, y el propietario de la organización puede optar en su lugar por una clave de máquina, que funciona como máximo 30 días. Ambas opciones se aplican solo a las correcciones auto-safe ([Operaciones con agentes](/es/docs/agentic-operations#findings)).

## Abrir una ventana

1. Al desbloquear, un administrador del equipo marca **Dejar que el agente trabaje cuando no haya nadie**.
2. Elige 8, 12 o 24 horas.
3. Lee la advertencia de abajo y marca su casilla. Empieza sin marcar, y la ventana solo se abre después de marcarla. La aceptación se registra con la versión del texto, la hora, el usuario y la organización. Una nueva versión del texto vuelve a preguntar antes del siguiente uso.

Durante la ventana:

- El ejecutor abre en su memoria de trabajo las máquinas y los repositorios aprobados, la clave SSH y los ajustes de la configuración ([detalles](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). La aprobación permanece sellada en el servidor de cuentas hasta que caduca.
- Ejecuta las comprobaciones con el intervalo del equipo y aplica solo correcciones auto-safe.
- Cualquier otra corrección y toda decisión que pudiera perder datos esperan como tarjeta de pregunta en el chat automático, y los administradores del equipo reciben un aviso y una alerta.
- El ejecutor informa cada 2 minutos. Una ventana en silencio durante 10 minutos se marca como detenida, se abre un hallazgo de agente detenido, y se alerta al administrador que la abrió y a los administradores del equipo.

## Fin de la ventana

El ejecutor no inicia trabajo nuevo y pide al administrador que abrió la ventana que elija una de dos respuestas. **Continuar hasta que termine la tarea actual (como máximo 2 horas)** deja que la tarea en curso continúe hasta que acabe, como muy tarde hasta que caduque la aprobación, y después elimina el contenedor. **Eliminar el contenedor ahora** lo elimina de inmediato. Cuando el trabajo ha terminado, el ejecutor descarta las partes abiertas de la configuración. El historial de chat del agente se conserva.

## Riesgos

Mientras nadie vigila, el agente puede detener un servicio, borrar datos que toca una corrección o aplicar un cambio erróneo. Rediacc usa IA, y la IA puede cometer errores. Los Términos de Rediacc se aplican a todo lo que hace el agente en una ventana.

Los pasos que implican pérdida de datos nunca quedan cubiertos por una ventana, una autorización ni una concesión. Cada uno hace su propia pregunta cuando se ejecuta. El modo permanece desactivado en todas las instalaciones hasta que Rediacc marque como revisado el texto de consentimiento vigente, y hasta entonces la opción aparece deshabilitada con ese motivo.

## La clave de máquina

El propietario de una organización puede optar por una clave que guarda una máquina, para comprobaciones desatendidas sin ventana. Abre las máquinas y los repositorios aprobados, la clave SSH y los ajustes de la configuración, y no contiene la clave de la organización. Tiene el mismo límite auto-safe y la misma puerta de revisión.

El texto de peligro es más estricto: hasta que se revoque o caduque (como máximo a los 30 días), la clave de la máquina puede abrir las máquinas y los repositorios aprobados con sus secretos. La aceptación se registra por separado, y la clave aparece en una lista con un botón **Revocar**. Una clave robada es una brecha, y se avisa al propietario mediante el aviso de brecha. Actívala solo en una máquina de confianza, tanto física como administrativa.

## Relacionado

- [Operaciones con agentes](/es/docs/agentic-operations)
- [Avisos de seguridad](/es/docs/security-advisories)
- [Modelo de seguridad](/es/docs/security-model)
