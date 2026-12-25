---
title: "Solución de problemas: Docker"
description: "Corrige contenedores en el daemon de Docker equivocado, contenedores sin red y un daemon de repositorio que falla tras una actualización del agente de Rediacc."
category: Guides
tags:
  - operations
subcategory: operations
order: 10.2
language: es
sourceHash: "baaa161ad9ff5978"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Solución de problemas: Docker

Cada repositorio ejecuta su propio daemon de Docker, aislado del host y de los demás repositorios. La mayoría de las sorpresas con Docker vienen de hablar con el daemon equivocado o de ese aislamiento.

## Los comandos de Docker usan el daemon equivocado

Cada repositorio tiene su propio daemon de Docker. Ejecuta los comandos de Docker a través del shell del repositorio, que selecciona el daemon correcto:

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

Los contenedores que aparecen en el Docker del propio host suelen proceder de un `sudo docker` en un Rediaccfile. `sudo` descarta el entorno que selecciona el daemon del repositorio, y Rediacc bloquea la llamada. Quita `sudo`: las funciones del Rediaccfile ya se ejecutan con los privilegios que necesitan.

## Sin red dentro de `docker run`

Un contenedor iniciado con un `docker run` simple dentro de un shell de repositorio no tiene una red enrutable, así que `apt update`, `pip install` y `curl` fallan en el DNS. Es intencionado: los repositorios están aislados entre sí, y los servicios iniciados con `renet compose` reciben sus propias direcciones. Para un contenedor puntual, añade `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

Para los servicios de producción, usa un Rediaccfile ([Servicios](/es/docs/services)).

## El daemon falla tras una actualización del agente de Rediacc

La configuración de Docker del repositorio se reconstruye en cada arranque, así que no hace falta ninguna migración. Reinicia los daemons de los repositorios con la versión instalada, de un repositorio en uno. Esto reinicia los contenedores de cada repositorio:

```bash
rdc machine restart-services server-1 --include-docker
```

Si un repositorio sigue fallando, detenlo e inícialo, y después lee los hallazgos de la máquina:

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## Relacionado

- [Solución de problemas](/es/docs/troubleshooting)
- [Servicios](/es/docs/services)
