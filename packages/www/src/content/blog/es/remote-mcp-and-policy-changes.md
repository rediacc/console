---
title: "MCP remoto: un agente que solo puede leer lo que su persona puede leer"
description: "Dale a un agente de IA una URL en lugar de una terminal, y actuará con los mismos derechos que la persona que lo creó: una configuración, una región, tokens de corta duración."
author: Rediacc
publishedDate: 2026-11-25
updatedDate: 2026-12-17
category: announcement
tags:
  - mcp
  - ai-agents
  - security
  - policy
featured: false
language: es
audience: "Equipos que quieren que un agente de IA opere sus servidores sin darle un shell ni una credencial maestra"
readerProblem: "Un agente conectado a la infraestructura suele heredar mucho más acceso del que necesita la tarea, y una credencial de agente filtrada puede abrirlo todo."
benefit: "Un agente llega a una sola configuración, con los derechos de su creador y nada más, y el acceso termina solo."
proofSource:
  - packages/www/src/content/docs/en/ai-agents-mcp-remote.md
  - packages/www/src/content/docs/en/ai-agents-safety.md
  - packages/www/src/content/docs/en/security-model.md
sourceHash: "d449abea6d55334a"
sourceCommit: "68b3981089cc7d0510c6f056c3e436bd850372b5"
---

> **En resumen.** Para los equipos que quieren que un agente de IA trabaje en sus servidores, la preocupación es sencilla: una vez conectado, ¿qué puede ver y cambiar el agente? Con MCP remoto, el agente recibe una URL que llega a una sola configuración, actúa con los derechos de la persona que la creó y usa tokens que duran como mucho 1 hora.
>
> - Una autorización llega a **una configuración** en **una región**.
> - Los tokens de acceso duran **1 hora** como máximo, los tokens de renovación **30 días** como máximo, y ninguno sobrevive a la autorización.
> - La URL de una autorización dura **7 días** por defecto y **30 días** como máximo.

## El problema

Un agente de IA que opera infraestructura necesita alguna credencial. Las opciones habituales son malas: una cuenta de shell en un servidor o un token de API con un alcance mucho más amplio que la tarea. En ambos casos, el agente puede leer cosas que su operador nunca quiso compartir, y una credencial copiada sigue funcionando hasta que alguien se da cuenta.

La pregunta que hace un responsable de seguridad no es cómo se conecta el agente. Es a qué puede llegar una vez conectado y cuánto cuesta una filtración.

## Qué cambia

El agente se conecta a una URL en lugar de a una máquina. MCP (Model Context Protocol, la forma estándar en que los clientes de IA llaman a herramientas) transporta las peticiones, y las llamadas a herramientas se ejecutan en el ejecutor de la organización, no en un portátil.

- **Al agente se le juzga como a su persona.** La política de la organización, acotada por la política del equipo, fija el techo. El agente solo actúa donde lo permiten a la vez ese techo y una autorización humana. No puede editar la política, leer valores de secretos ni ampliar su propia autorización.
- **El alcance es una configuración.** Un usuario con tres configuraciones crea tres autorizaciones. Una llamada que nombra otra configuración se rechaza antes de que se ejecute nada.
- **El alcance es una región.** Una autorización vive en la región que la creó. Una petición que llega a otra región recibe como respuesta la URL correcta y no se reenvía.
- **El acceso termina cuando toca.** Los tokens caducan con la autorización, una autorización revocada deja de funcionar en la siguiente renovación del token, y presentar dos veces un token de renovación revoca la autorización.

Cómo protege la autorización las claves de la configuración se describe en el [modelo de seguridad](/es/docs/security-model).

## Cómo se ve

1. Crea una autorización para una configuración en el portal de la cuenta. Elige una caducidad, si es de solo lectura o no, las herramientas permitidas y los patrones de nombres de máquinas y repositorios.
2. Pega la URL de la autorización en el cliente MCP.
3. Los clientes interactivos como claude.ai inician sesión con OAuth. Los agentes sin interfaz usan el token bearer de la autorización.

El servidor local, `rdc mcp serve`, sigue disponible para un agente que se ejecuta junto a la CLI. Funciona con el acceso de la máquina en la que se ejecuta, dentro del mismo techo de política.

Cuando una autorización caduca o se rota una clave, las llamadas del agente fallan con un error claro y un enlace para volver a autorizar, así que un agente desfasado se detiene en lugar de funcionar a medias.

## Pruebas

El servicio aplica estos límites, documentados en la [referencia de MCP remoto](/es/docs/ai-agents-mcp-remote):

| Límite | Valor |
|---|---|
| Configuraciones por autorización | 1 |
| Regiones por autorización | 1 |
| Duración del token de acceso | 1 hora o el tiempo que le quede a la autorización, lo que sea menor |
| Duración del token de renovación | 30 días o el tiempo que le quede a la autorización, lo que sea menor |
| Duración de la autorización | 7 días por defecto, 30 días como máximo |
| Ritmo | 60 llamadas por minuto, 5 simultáneas, por autorización |

## Límites

- **Una credencial filtrada actúa como su persona.** La URL por sí sola no abre nada. Hasta que la concesión caduca o se revoca, una credencial filtrada puede hacer lo que su creador podía hacer en esa única configuración. No abre ninguna otra configuración de la organización ni nada fuera del ejecutor de su región.
- **La salida de las herramientas llega al proveedor del modelo.** Todo lo que lee el agente va al proveedor de IA que conecta el usuario. Rediacc no elige ese proveedor.
- **La política guardada antes de esta versión se rechaza.** Un propietario o un administrador tiene que volver a escribirla. Las escrituras de configuración hechas a través del ejecutor alojado se comprueban contra el techo de política antes de guardarse.
- **Los agentes locales mantienen el mismo techo.** `rdc config edit` se rechaza para todo agente local, y ninguna variable de entorno lo habilita. Lo ejecuta una persona en un terminal. Los campos sueltos se pueden seguir cambiando con `rdc config field set`, y uno secreto solo con su valor actual.

## Siguiente paso

La configuración lleva unos minutos y empieza en [Configuración del servidor MCP](/es/docs/ai-agents-mcp).
