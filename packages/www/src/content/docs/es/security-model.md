---
title: Modelo de seguridad
description: Quién puede ver qué en el almacenamiento de configuración, cómo se acotan las claves, cómo se aprueban los comandos peligrosos y qué se puede recuperar.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: es
sourceHash: "202e6d7d5c694fd0"
sourceCommit: "1fa326d94e7987ebde181d8b02d517da377a0530"
---

# Modelo de seguridad

Esta página indica qué protege el almacenamiento de configuración, qué clave abre qué, cómo se aprueban los comandos peligrosos y qué se puede recuperar. Para la puesta en marcha, consulta [Almacenamiento de configuración](/es/docs/config-storage); para las sesiones y los tokens, consulta [Seguridad de la cuenta y API](/es/docs/account-security).

## La regla

Una clave de la organización cifra las configuraciones de todos los equipos, o una clave por equipo cuando el [aislamiento por equipo](/es/docs/config-storage#team-isolation) está activado. El servidor guarda solo texto cifrado. Nunca tiene ninguna de estas claves, el secreto de desbloqueo de un miembro ni la clave privada de un miembro, así que no puede descifrar una configuración. El servicio de comandos alojado abre partes de una configuración en su memoria de trabajo mientras trabaja. Para el chat de IA es toda la configuración, pero de las claves de los proveedores de IA solo la que está en uso. [Qué abre, y durante cuánto tiempo](/es/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Quién puede ver qué

![Jerarquía de claves](/img/security-key-hierarchy.svg)

![Quién puede ver el contenido de la configuración](/img/security-who-can-see.svg)

| El atacante tiene | Ve el contenido de la configuración | Por qué |
|---|---|---|
| Solo una copia de la base de datos | No | Los datos de configuración no se guardan en la base de datos |
| La base de datos y el almacenamiento de objetos | No | Las capas propias del servidor no bastan sin la clave de desbloqueo de un miembro |
| Un compromiso completo del servidor | No a partir de los datos almacenados | En el servidor no hay clave de la organización, ni secreto de desbloqueo ni clave privada. Un servidor que sirve una aplicación web modificada puede usar la clave mientras una configuración está desbloqueada ([Lo que ningún diseño puede impedir](/es/docs/security-model-console#what-no-design-can-stop)) |
| El dispositivo de un miembro eliminado | Lo que ya descargó | El siguiente cambio de clave no le da nada |
| Una credencial de agente filtrada | Como máximo una configuración, como ese usuario | Consulta [Modelo de seguridad: agentes y política](/es/docs/security-model-agents) |

El servidor sigue viendo los metadatos (ids de configuración, equipos, versiones, marcas de tiempo, tamaños) y puede rechazar o retrasar peticiones y eliminar configuraciones. Cada blob almacenado está vinculado a su almacén, configuración, equipo y versión, así que el servidor no puede intercambiar ni editar uno sin que se detecte, y la CLI rechaza una versión anterior a una que ya ha visto.

## Ámbito de las claves

![Ámbito de las claves](/img/security-key-scope.svg)

- Un almacén de configuración y una clave de la organización por organización de forma predeterminada. Los equipos son entonces un control de acceso en el servidor, no claves separadas. Con el [aislamiento por equipo](/es/docs/config-storage#team-isolation), cada equipo tiene su propio almacén y su propia clave.
- Cada miembro tiene una clave personal que da acceso a la clave de la organización, y cada una de las formas de desbloquear del miembro, una clave de desbloqueo o el código de recuperación, la abre.
- Cada configuración tiene su propia clave de contenido, así que una concesión para una configuración no abre ninguna otra.
- Un secreto de máquina registra una máquina sin interfaz y actúa como el miembro que lo generó.

## Aprobaciones y passkeys

Cada comando peligroso necesita una pulsación de una clave de aprobación, y la organización puede permitir excepciones temporales. Los roles y los modos están en [Modelo de seguridad: aprobaciones, cambio de clave y recuperación](/es/docs/security-model-approvals). Cada miembro conserva el código de recuperación y una segunda clave de desbloqueo.

## Política

Una política de la organización, acotada por una política del equipo, es el techo de lo que puede hacer un agente. Se guarda cifrada, así que el servidor no puede leerla. Solo la escriben los propietarios y administradores (y los administradores del equipo para su equipo), con verificación en dos pasos, una sesión elevada y una aprobación. Los detalles están en [Modelo de seguridad: agentes y política](/es/docs/security-model-agents#policy).

## Agentes y MCP remoto

Una URL MCP remota nombra una concesión y no contiene ninguna clave. La credencial viaja en una cabecera, y una credencial en la URL se rechaza. Una concesión caduca a los 7 días por defecto. Una credencial filtrada actúa como ese usuario en esa única configuración hasta que la concesión caduca o se revoca. Los detalles están en [Modelo de seguridad: agentes y política](/es/docs/security-model-agents#agents-and-remote-mcp).

## Cambio de clave

Cambiar la clave de la organización vuelve a cifrar todas las configuraciones, y los miembros eliminados no reciben nada ([detalles](/es/docs/security-model-approvals#key-change)).

## Qué se puede recuperar

Un dispositivo perdido o unas claves de desbloqueo perdidas se pueden recuperar con la segunda clave de desbloqueo o con el kit de recuperación. Un miembro que lo pierde todo es añadido de nuevo por un propietario o administrador. Si el último titular de claves lo pierde todo, no se puede recuperar nada. Consulta la [recuperación](/es/docs/security-model-approvals#what-is-recoverable).

## Relacionado

- [Modelo de seguridad: agentes y política](/es/docs/security-model-agents)
- [Modelo de seguridad: aprobaciones, cambio de clave y recuperación](/es/docs/security-model-approvals)
- [Modelo de seguridad: consola y navegador](/es/docs/security-model-console)
- [Almacenamiento de configuración](/es/docs/config-storage)
- [Seguridad de la cuenta y API](/es/docs/account-security)
