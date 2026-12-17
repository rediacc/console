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
sourceHash: "638ac64c9e89f4d0"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Modelo de seguridad

Esta página indica qué protege el almacenamiento de configuración, qué clave abre qué, cómo se aprueban los comandos peligrosos y qué se puede recuperar. Para la puesta en marcha, consulta [Almacenamiento de configuración](/es/docs/config-storage); para las sesiones y los tokens, consulta [Seguridad de la cuenta y API](/es/docs/account-security).

## La regla

Una clave de la organización cifra las configuraciones de todos los equipos. El servidor guarda solo texto cifrado. Nunca tiene la clave de la organización, el secreto de desbloqueo de un miembro ni la clave privada de un miembro, así que no puede descifrar una configuración.

## Quién puede ver qué

![Jerarquía de claves](/img/security-key-hierarchy.svg)

![Quién puede ver el contenido de la configuración](/img/security-who-can-see.svg)

| El atacante tiene | Ve el contenido de la configuración | Por qué |
|---|---|---|
| Solo una copia de la base de datos | No | Los datos de configuración no se guardan en la base de datos |
| La base de datos y el almacenamiento de objetos | No | Las capas propias del servidor no bastan sin la clave de desbloqueo de un miembro |
| Un compromiso completo del servidor | No | En el servidor no hay clave de la organización, ni secreto de desbloqueo ni clave privada |
| El dispositivo de un miembro eliminado | Lo que ya descargó | El siguiente cambio de clave no le da nada |
| Una URL de agente filtrada | Una configuración, como ese usuario | Consulta [Modelo de seguridad: agentes y política](/es/docs/security-model-agents) |

El servidor sigue viendo los metadatos (ids de configuración, equipos, versiones, marcas de tiempo, tamaños) y puede rechazar, retrasar o eliminar peticiones. Cada blob almacenado está vinculado a su almacén, configuración, equipo y versión, así que el servidor no puede intercambiar ni editar uno sin que se detecte, y la CLI rechaza una versión anterior a una que ya ha visto.

## Ámbito de las claves

![Ámbito de las claves](/img/security-key-scope.svg)

- Un almacén de configuración y una clave de la organización por organización. Los equipos son un control de acceso en el servidor, no claves separadas.
- Cada miembro tiene una clave personal que da acceso a la clave de la organización, y cada una de sus claves de desbloqueo (las passkeys y el código de recuperación) la abre.
- Cada configuración tiene su propia clave de contenido, así que una concesión para una configuración no abre ninguna otra.
- Un secreto de máquina registra una máquina sin interfaz y actúa como el miembro que lo generó.

## Aprobaciones y passkeys

Cada comando peligroso necesita una pulsación de una clave de aprobación, y la organización puede permitir excepciones temporales. Los roles y los modos están en [Modelo de seguridad: aprobaciones, cambio de clave y recuperación](/es/docs/security-model-approvals). Cada miembro conserva el código de recuperación y una segunda clave de desbloqueo.

## Política

Una política de la organización, acotada por una política del equipo, es el techo de lo que puede hacer un agente. Se guarda cifrada, así que el servidor no puede leerla. Solo la escriben los propietarios y administradores (y los administradores del equipo para su equipo), con verificación en dos pasos, una sesión elevada y una aprobación. Los detalles están en [Modelo de seguridad: agentes y política](/es/docs/security-model-agents#policy).

## Agentes y MCP remoto

Una URL MCP remota lleva la clave de una configuración y caduca a los 7 días por defecto. Una URL filtrada actúa como ese usuario en esa única configuración hasta que caduca o se revoca. Los detalles están en [Modelo de seguridad: agentes y política](/es/docs/security-model-agents#agents-and-remote-mcp).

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
