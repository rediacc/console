---
title: "Referencia del servidor: comandos"
description: "Los comandos de rdc para repositorios, compose, daemons, proxy, estado, puntos de control y mantenimiento en un servidor, y los pocos comandos que se ejecutan en el propio servidor."
category: Concepts
tags:
  - operations
  - cli
subcategory: architecture
order: 3.1
language: es
sourceHash: "7cddf6671a5237c9"
sourceCommit: "e09780fa8ef5736dee6aef61de4e8dffdab3ef64"
---

# Referencia del servidor: comandos

Cada tarea del servidor tiene un comando de `rdc` que se ejecuta desde la estación de trabajo, gestiona las credenciales y resuelve la máquina. Unos pocos comandos se ejecutan en el propio servidor, dentro de un Rediaccfile o en una shell de root abierta con `rdc term connect`. Ejecuta cualquier comando con `--help` para ver todas las opciones. Para los flujos de trabajo, consulta [Referencia del servidor](/es/docs/server-reference).

## Repositorios

| Tarea | Comando |
|---|---|
| Listar | `rdc repo list -m server-1` |
| Detalles | `rdc repo status my-app` |
| Crear | `rdc repo create my-app -m server-1 --size 2G` |
| Iniciar (montar y después `up()`) | `rdc repo up my-app` |
| Detener (`down()`) | `rdc repo down my-app` |
| Fork (listo en segundos, sea cual sea el tamaño) | `rdc repo fork my-app --tag {tag}` |
| Ampliar en ejecución | `rdc repo expand my-app --size 4G` |
| Eliminar con todos los datos | `rdc repo delete my-app` |

## Compose y Docker

Dentro de un Rediaccfile, `up()` y `down()` inician y detienen los servicios con `renet compose`, un comando del agente de Rediacc en el servidor:

```bash
renet compose -- up -d
renet compose -- down
```

Desde la estación de trabajo, lee los registros y ejecuta comandos en un contenedor con `rdc`:

```bash
rdc repo logs my-app -c {container}
rdc repo exec my-app -c {container} -- ps aux
```

Ejecuta compose desde el directorio que contiene `docker-compose.yml`.

## Estado

```bash
rdc machine status server-1        # system, repositories, containers and services
rdc repo list -m server-1          # repositories with status and disk usage
rdc repo status my-app             # one repository: mount, daemon, containers, disk
```

## Daemons

Cada repositorio tiene su propio daemon de Docker, que se inicia y se detiene con el repositorio:

```bash
rdc repo status my-app             # is the daemon running
rdc repo health my-app             # run the repository's health checks
rdc repo repair my-app             # run its repair steps, then check again
```

## Proxy

```bash
rdc machine infra show server-1    # proxy, DNS and certificate configuration
rdc machine infra push server-1    # apply it to the machine
```

En el servidor, `sudo renet proxy status`, `sudo renet proxy routes` y `sudo renet proxy health` informan del proxy, sus rutas y su salud. Las rutas proceden de las etiquetas de los contenedores. Consulta [Redes](/es/docs/networking).

## Puntos de control

Un punto de control guarda el estado de los contenedores en ejecución, de modo que un fork o una restauración puede reanudarlos donde estaban. Captura uno al hacer el fork:

```bash
rdc repo fork my-app --tag {tag} --checkpoint
```

El fork reanuda los procesos guardados en su primer `rdc repo up`. La imagen de memoria solo se vuelve a cargar si no se ha ejecutado nada en el disco desde que se tomó. En caso contrario, la aplicación arranca desde su disco, y rdc lo indica. Consulta [Reglas de migración en vivo](/es/docs/rules-of-rediacc-criu).

## Copias de seguridad

Usa `rdc backup snapshot` y `rdc repo push` o `rdc repo pull`. Gestionan las credenciales y la resolución de máquinas. Consulta [Copia de seguridad y restauración](/es/docs/backup-restore).

## Mantenimiento

```bash
rdc machine prune server-1 --dry-run   # preview leftover resources
rdc machine prune server-1             # remove them
rdc datastore list server-1            # datastores on the machine
rdc datastore status <datastore>       # one datastore: usage, repositories, snapshots
rdc repo trim -m server-1              # return freed space to the datastore
rdc machine repair server-1            # run the safe fixes for health findings
```

## Sandbox del sistema de archivos

Las sesiones de shell abiertas en un repositorio, con `rdc term connect my-app` o `rdc vscode connect my-app`, quedan confinadas a los archivos de ese repositorio. El confinamiento lo aplica el servidor, sin nada que configurar.

## Hub

`renet hub` instala y gestiona entornos por usuario en el servidor. Consulta [Hub](/es/docs/hub).

## Relacionado

- [Referencia del servidor](/es/docs/server-reference)
- [Referencia del servidor: almacenamiento](/es/docs/server-reference-storage)
- [La CLI y el agente de servidor](/es/docs/cli-and-server-agent)
