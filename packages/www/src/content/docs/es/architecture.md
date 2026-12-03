---
title: Arquitectura
description: 'Cómo funciona Rediacc: la división entre rdc y renet, los daemons de Docker aislados por repositorio y dónde vive el estado'
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: es
sourceHash: "1c3bbab113f92902"
sourceCommit: "bea91be5f96fdcda74e888a14bf3f6e31bf1aad3"
---

# Arquitectura

Rediacc son dos herramientas que se comunican por SSH: `rdc` en la estación de trabajo del operador y `renet` en cada servidor. Esta página explica cómo se reparten el trabajo, cómo se aíslan los repositorios y dónde vive la configuración.

## Pila completa

El tráfico fluye desde internet a través de un proxy inverso hasta daemons de Docker aislados, cada uno respaldado por almacenamiento cifrado.

![Arquitectura de la pila completa](/img/arch-full-stack.svg)

Cada repositorio tiene su propio daemon de Docker, su propia subred de IP de loopback (una /26, 64 direcciones) y su propio volumen BTRFS cifrado con LUKS. Un servidor de rutas descubre los contenedores en ejecución en todos los daemons y alimenta con ellos el enrutamiento de Traefik.

## Dos herramientas

![Arquitectura de dos herramientas](/img/arch-two-tool.svg)

- **rdc** se ejecuta en macOS, Linux o Windows. Lee la configuración local, se conecta a los servidores por SSH e invoca a renet.
- **renet** se ejecuta en el servidor con privilegios de root. Gestiona las imágenes de disco cifradas, los daemons de Docker, la orquestación de servicios y el proxy inverso.

Cada comando de `rdc` se convierte en una llamada SSH que ejecuta renet en el servidor, así que no hace falta entrar por SSH manualmente. Para una regla práctica sobre qué herramienta usar, consulta [rdc frente a renet](/es/docs/rdc-vs-renet). Para un clúster de pruebas local, consulta [VM experimentales](/es/docs/experimental-vms).

## El usuario rediacc

`rdc machine setup` crea un usuario de sistema `rediacc` (UID 7111, shell `/sbin/nologin`) que es propietario de los archivos de los repositorios y ejecuta las funciones del Rediaccfile. Nadie inicia sesión con él. `rdc` se conecta como el usuario SSH configurado (por ejemplo `deploy`), y renet ejecuta el trabajo de los repositorios como `rediacc` mediante `sudo`.

1. El usuario SSH necesita privilegios de `sudo`.
2. Todos los datos de los repositorios pertenecen a `rediacc`, sea cual sea el usuario SSH que los gestione.
3. `up()` y `down()` de un Rediaccfile se ejecutan como `rediacc`.

## Aislamiento de Docker

Cuando se monta un repositorio, renet inicia para él un daemon de Docker dedicado, con su propio socket nombrado según el ID de red del repositorio:

```
/var/run/rediacc/net-2816/docker-2816.sock
```

- Los contenedores de repositorios distintos no pueden verse entre sí.
- Cada repositorio tiene su propia caché de imágenes, sus redes y sus volúmenes.
- El daemon de Docker del propio host, si lo hay, permanece aparte.

A las funciones del Rediaccfile se les asigna `DOCKER_HOST` con el socket correcto de forma automática. Los datos del daemon viven dentro del montaje cifrado del repositorio, por lo que quedan aislados del host y de los demás repositorios.

Un agente de IA que entra en un repositorio con `rdc term connect <repo>` obtiene el mismo aislamiento: una sesión `rediacc` sin privilegios en su propio espacio de nombres de montaje, limitada a ese único daemon. El flujo de trabajo que empieza por un fork añade un fork copy-on-write por tarea, de modo que el agente nunca toca un repositorio grand (de producción). Consulta [Seguridad y salvaguardas de los agentes de IA](/es/docs/ai-agents-safety).

## Estructura de la configuración

Todo el estado de la CLI es un único archivo JSON bajo `~/.config/rediacc/`, como `rediacc.json`. La configuración predeterminada se crea en el primer uso, y `rdc config init <name>` crea una con nombre. El SSH directo no necesita ningún servicio externo. La [sincronización cifrada de la configuración](/es/docs/config-storage), opcional, guarda el mismo archivo por equipo. Los campos, los depósitos y la edición segura están en [Estructura de la configuración](/es/docs/architecture-config).

## Más detalle

- [Almacenamiento y cifrado](/es/docs/architecture-storage), repositorios LUKS, backends de almacenamiento y repositorios de Kubernetes
- [Estructura de la configuración](/es/docs/architecture-config), el archivo de configuración y cómo editarlo

## Relacionado

- [rdc frente a renet](/es/docs/rdc-vs-renet)
- [Referencia del servidor](/es/docs/server-reference)
- [Modelo de seguridad](/es/docs/security-model)
