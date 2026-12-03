---
title: "Referencia del servidor: comandos"
description: "Los comandos de renet para repositorios, compose, daemons, proxy, estado, puntos de control y mantenimiento en un servidor."
category: Concepts
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: es
sourceHash: "c5377af213da0ba6"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Referencia del servidor: comandos

`renet` es el binario del lado del servidor y necesita root (`sudo`). La mayoría de las tareas tienen un equivalente de `rdc` que gestiona las credenciales y la resolución de máquinas, y es preferible desde una estación de trabajo. Ejecuta `renet <command> --help` para ver todas las opciones. Para la estructura y los flujos de trabajo, consulta [Referencia del servidor](/es/docs/server-reference).

## Repositorios

| Tarea | Comando |
|---|---|
| Listar | `renet repository list` |
| Detalles | `renet repository status --name {uuid}` |
| Crear | `renet repository create --name {uuid} --network-id {id} --size 2G` |
| Iniciar (montar y después `up()`) | `renet repository up --name {uuid} --network-id {id} --password-stdin` |
| Detener (`down()`) | `renet repository down --name {uuid} --network-id {id}` |
| Fork (instantáneo, copy-on-write) | `renet repository fork --name {uuid} --tag {tag}` |
| Ampliar en ejecución | `renet repository expand --name {uuid} --size 4G` |
| Eliminar con todos los datos | `renet repository delete --name {uuid} --network-id {id}` |

## Compose y Docker

```bash
sudo renet compose -- up -d
sudo renet compose -- logs -f
sudo renet docker --network-id {id} -- ps
sudo renet docker --network-id {id} -- logs -f {container}
```

Ejecuta compose desde el directorio que contiene `docker-compose.yml`.

## Estado

```bash
renet ps                      # overall status
renet list all                # system, containers and repositories
renet list containers         # containers across all daemons
renet list repositories       # status and disk usage
renet ips --network-id {id}   # IP allocations of one network
```

## Daemons

Cada repositorio tiene su propio daemon de Docker:

```bash
renet daemon status --network-id {id}
renet daemon start  --network-id {id}
renet daemon stop   --network-id {id}
renet daemon logs   --network-id {id}
```

## Proxy

```bash
renet proxy status      # proxy and router health
renet proxy routes      # configured routes
renet proxy refresh     # re-read routes from running containers
renet proxy up          # start (and `down` to stop)
renet proxy logs
```

Las rutas proceden de las etiquetas de los contenedores. Consulta [Redes](/es/docs/networking).

## Puntos de control

Los puntos de control guardan el estado de los contenedores en ejecución (CRIU):

```bash
renet checkpoint create   --network-id {id}
renet checkpoint restore  --network-id {id}
renet checkpoint validate --network-id {id}
```

## Copias de seguridad

Usa `rdc backup snapshot` y `rdc repo push` o `rdc repo pull` en lugar de los comandos `renet backup`, ya que gestionan las credenciales y la resolución de máquinas. Consulta [Copia de seguridad y restauración](/es/docs/backup-restore).

## Mantenimiento

```bash
renet prune --dry-run       # preview orphaned networks and IPs
renet prune                 # remove them
renet datastore status      # datastore health
renet datastore validate    # filesystem integrity check
renet datastore expand      # grow the datastore online
```

## Sandbox del sistema de archivos

Las sesiones SSH en un repositorio se ejecutan dentro de un sandbox de sistema de archivos Landlock. `renet sandbox-exec --detect` informa de si el kernel lo admite.

## Hub

`renet hub` instala y gestiona entornos por usuario. Consulta [Hub](/es/docs/hub).

## Relacionado

- [Referencia del servidor](/es/docs/server-reference)
- [Referencia del servidor: almacenamiento](/es/docs/server-reference-storage)
- [rdc frente a renet](/es/docs/rdc-vs-renet)
