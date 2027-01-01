---
title: "Modelo de seguridad: agentes y política"
description: "Qué pueden alcanzar una concesión de agente y una URL MCP remota, cuánto duran y cómo las limitan la política de la organización y del equipo."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: es
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Modelo de seguridad: agentes y política

Un agente de IA se conecta a Rediacc mediante una URL MCP remota. Esta página indica qué puede alcanzar esa URL y qué política la limita. El modelo más amplio está en [Modelo de seguridad](/es/docs/security-model).

## Agentes y MCP remoto

![Flujo de MCP remoto](/img/security-remote-mcp-flow.svg)

Una concesión de agente es el titular de la clave detrás de una URL MCP remota. Abre una configuración, o solo las máquinas y los repositorios que nombra la concesión. Una concesión que nombra máquinas y ningún repositorio alcanza los repositorios que están en esas máquinas. Nunca lleva la clave de la organización. Un agente lee como máximo lo que lee su persona. El servicio de comandos alojado puede conservar en su memoria de trabajo las partes abiertas entre llamadas hasta que termine la concesión ([detalles](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Duración.** Una URL vive 7 días por defecto y 30 como máximo, y después caduca o se revoca. A un cliente que tiene una concesión caducada se le envía a autorizar de nuevo.
- **Ámbito.** Una concesión alcanza una configuración en una región (eu, us o asia). Una URL presentada a otra región se rechaza, con la región correcta indicada, y nunca se reenvía. Las instalaciones on-premise son de una sola región.
- **Aprobación.** Un agente actúa solo donde lo permiten una autorización humana y el techo de la política. Algunos pasos esperan la aprobación de una persona, y otros pasos pueden ejecutarse sin preguntar.
- **Límites.** Un agente no puede editar la política, leer valores secretos ni ampliar su propia concesión.
- **Radio de impacto.** La URL por sí sola no abre nada. Una credencial filtrada actúa como ese usuario en su única configuración hasta que la concesión caduca o se revoca. Revoca la concesión desde el portal de la cuenta.

La salida de las herramientas llega al proveedor de modelos que conecta el usuario, que Rediacc no elige. Consulta [Seguridad de los agentes de IA](/es/docs/ai-agents-safety).

### On-premise

Las instalaciones on-premise no tienen ningún componente alojado en el camino. El acceso al host sustituye al límite del servicio alojado, y las llamadas a las herramientas se ejecutan en el propio servicio de comandos del cliente.

## Política

![Techo de la política](/img/security-policy-ceiling.svg)

Un agente actúa solo donde lo permiten la autorización humana y la intersección de la política de la organización y del equipo.

La política es un registro sellado aparte. El servidor no puede leerla, y un registro repetido o intercambiado no supera su comprobación de integridad.

- **Quién la escribe.** Solo un propietario o administrador de la organización escribe la política de la organización. Un administrador del equipo, propietario o administrador escribe la política de ese equipo.
- **Cómo.** Una escritura necesita verificación en dos pasos, una sesión elevada y una aprobación.
- **Quién la lee.** Todos los miembros y todos los servicios de comandos que los atienden.
- **Bloqueos.** Un ajuste que bloquea la organización se ignora en la política de un equipo.
- **Sin política.** Una configuración sin registro de política usa un valor por defecto según el rol: los propietarios y administradores pueden actuar, los miembros no. A través del servicio de comandos, incluso un propietario o un administrador solo cambia una aplicación original con una passkey para ese único paso. Se pide en la consola web, también en la tarjeta del asistente, y `rdc --proxy` muestra un enlace a la página de aprobación. Una IA conectada no cambia ningún original.

## Relacionado

- [Modelo de seguridad](/es/docs/security-model)
- [Seguridad de los agentes de IA](/es/docs/ai-agents-safety)
- [Modelo de seguridad: consola y navegador](/es/docs/security-model-console)
