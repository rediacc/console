---
title: Arquitectura
description: 'Lo que Rediacc da a cada repositorio: la CLI y el agente de servidor, un daemon de Docker aislado y cifrado por repositorio, y dónde vive la configuración'
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: es
sourceHash: "0044f3aacab2aaa9"
sourceCommit: "c2b666acb2624f552dd9dc3e32771ae87f056860"
---

# Arquitectura

Rediacc tiene dos partes que se comunican por SSH: la CLI `rdc` en la estación de trabajo del operador y el agente de Rediacc en cada servidor. Esta página explica cómo se reparten el trabajo, qué aislamiento recibe cada repositorio y dónde vive la configuración.

## Pila completa

El tráfico fluye desde internet a través de un proxy inverso hasta los repositorios de un servidor. Cada repositorio es su propia unidad aislada:

- **Su propio daemon de Docker.** Los contenedores, las imágenes, las redes y los volúmenes pertenecen a un solo repositorio.
- **Su propio rango de red privado.** Cada servicio recibe su propia dirección, y los contenedores de repositorios distintos no pueden comunicarse entre sí.
- **Su propia clave de cifrado.** El repositorio está cifrado en reposo, y la clave se guarda en la configuración del cliente.

El proxy inverso (Traefik) descubre los contenedores en ejecución en todos los repositorios y les dirige el tráfico público, sin configuración manual del proxy. Consulta [Redes](/es/docs/networking).

## Dos herramientas

- **rdc** se ejecuta en macOS, Linux o Windows. Lee la configuración local, se conecta a los servidores por SSH y dirige al agente de Rediacc.
- **El agente de Rediacc** se ejecuta en el servidor con privilegios de root. Gestiona los repositorios cifrados, sus daemons de Docker, la orquestación de servicios y el proxy inverso. `rdc` lo instala y lo mantiene actualizado.

Cada comando de `rdc` hace su trabajo por SSH, así que no hace falta entrar por SSH manualmente. Para una regla práctica sobre las dos partes, consulta [La CLI y el agente de servidor](/es/docs/cli-and-server-agent). Para un clúster de pruebas local, consulta [VM experimentales](/es/docs/experimental-vms).

## El usuario rediacc

`rdc machine setup` crea un usuario de sistema `rediacc` que es propietario de los archivos de los repositorios y ejecuta las funciones del Rediaccfile. Nadie inicia sesión con él. `rdc` se conecta como el usuario SSH configurado (por ejemplo `deploy`), y el trabajo de los repositorios se ejecuta como `rediacc`.

1. El usuario SSH necesita privilegios de `sudo`.
2. Todos los datos de los repositorios pertenecen a `rediacc`, sea cual sea el usuario SSH que los gestione.
3. `up()` y `down()` de un Rediaccfile se ejecutan como `rediacc`.

## Aislamiento de Docker

Cuando se inicia un repositorio, recibe un daemon de Docker dedicado:

- Los contenedores de repositorios distintos no pueden verse entre sí.
- Cada repositorio tiene su propia caché de imágenes, sus redes y sus volúmenes.
- El daemon de Docker del propio host, si lo hay, permanece aparte.

Las funciones del Rediaccfile y las shells del repositorio llegan automáticamente al daemon correcto, con `DOCKER_HOST` ya configurado. Los datos del daemon viven dentro del repositorio cifrado, por lo que quedan aislados del host y de los demás repositorios.

Un agente de IA que entra en un repositorio con `rdc term connect <repo>` obtiene el mismo aislamiento: una sesión `rediacc` sin privilegios confinada a ese repositorio y a su único daemon. El flujo de trabajo que empieza por un fork da a cada tarea su propio fork, de modo que el agente nunca toca un repositorio grand (de producción). Consulta [Seguridad y salvaguardas de los agentes de IA](/es/docs/ai-agents-safety).

## Estructura de la configuración

Todo el estado de la CLI es un único archivo JSON bajo `~/.config/rediacc/`, como `rediacc.json`. La configuración predeterminada se crea en el primer uso, y `rdc config init <name>` crea una con nombre. El SSH directo no necesita ningún servicio externo. La [sincronización cifrada de la configuración](/es/docs/config-storage), opcional, guarda el mismo archivo por equipo. Sus secciones y la edición segura están en [Estructura de la configuración](/es/docs/architecture-config).

## Más detalle

- [Almacenamiento y cifrado](/es/docs/architecture-storage), repositorios cifrados, backends de almacenamiento y repositorios de Kubernetes
- [Estructura de la configuración](/es/docs/architecture-config), el archivo de configuración y cómo editarlo

## Relacionado

- [La CLI y el agente de servidor](/es/docs/cli-and-server-agent)
- [Referencia del servidor](/es/docs/server-reference)
- [Modelo de seguridad](/es/docs/security-model)
