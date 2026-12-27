---
title: Configuración del Hub
description: "Configura los entornos del Hub con etiquetas: rutas, plantillas de contenedor, Docker por usuario, límites, hooks, tiempo de inactividad y modo efímero."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: es
sourceHash: "612072087601eda5"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Configuración del Hub

Todo el comportamiento del Hub se define con etiquetas en el servicio Hub. Los secretos van en `hub/.env`, nunca en etiquetas. Para la instalación, consulta [Hub](/es/docs/hub).

## Rutas

`rediacc.hub.route.<prefix>=<port>` asigna `<prefix>.<domain>` a un puerto del contenedor del usuario.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Cada prefijo necesita además un router de Traefik que apunte al puerto del Hub.

## Plantilla de contenedor

| Etiqueta | Significado | Valor por defecto |
|---|---|---|
| `rediacc.hub.image` | Imagen del contenedor | opción `--container-image` |
| `rediacc.hub.command` | Comando de arranque, compatible con `bash -c` | ninguno |
| `rediacc.hub.user` | Usuario del contenedor, se recomienda que no sea root | `vscode` |
| `rediacc.hub.workspace` | Punto de montaje del espacio de trabajo | `/workspace` |
| `rediacc.hub.shm_size` | Memoria compartida en bytes | 1 GB |
| `rediacc.hub.docker` | `per-user` da a cada usuario un daemon de Docker dedicado | ninguno |

El comando puede usar `__SERVICE_IP__` (o `${SERVICE_IP}`) para la dirección propia del contenedor. La forma con `__` evita una expansión prematura por parte de compose.

## Docker por usuario

Con `rediacc.hub.docker=per-user`, cada usuario obtiene un `dockerd` dedicado, disponible como `/var/run/docker.sock` en su contenedor. Los usuarios ejecutan `docker build` y `docker run` sin contenedores privilegiados ni Docker-in-Docker, y no pueden ver los contenedores ni las imágenes de otros usuarios. El data-root persiste entre sesiones, de modo que las imágenes en caché siguen ahí tras superarse el tiempo de inactividad.

## Límites

| Etiqueta | Ejemplo | Se aplica a |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 núcleos) | El contenedor y el daemon del usuario |
| `rediacc.hub.limits.memory` | `8G` | El contenedor y el daemon del usuario |

## Varias plantillas

Los usuarios eligen una plantilla al iniciar sesión con `https://code.example.com/_hub/login?template=python`. Cambiar la plantilla en un inicio de sesión posterior reconstruye el contenedor. Las plantillas se definen con `rediacc.hub.templates.<name>.<field>`, donde los campos son `image`, `command` y `user`. `rediacc.hub.template` nombra la predeterminada.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Las etiquetas planas `rediacc.hub.image` y `rediacc.hub.command` definen la plantilla predeterminada implícita.

## Hooks del ciclo de vida

Los hooks se ejecutan en el contenedor como el usuario del contenedor.

| Etiqueta | Se ejecuta |
|---|---|
| `rediacc.hub.hook.on_create` | Tras crear un contenedor, también después de superarse el tiempo de inactividad |
| `rediacc.hub.hook.checkpoint.pre_dump` | No se llama en esta versión |
| `rediacc.hub.hook.checkpoint.post_restore` | No se llama en esta versión |

## Tiempo de inactividad

Cuando un contenedor está inactivo durante más que `--idle-timeout`, el Hub lo elimina y detiene el daemon del usuario. El espacio de trabajo y la carpeta personal se conservan, salvo en el modo efímero. La siguiente visita crea un contenedor nuevo. Los archivos del espacio de trabajo y de la carpeta personal están ahí. Los programas en ejecución, las sesiones de terminal y todo lo instalado en otro lugar del contenedor ya no están. `--idle-timeout=0` mantiene los contenedores en ejecución indefinidamente.

`--checkpoint` y la etiqueta `rediacc.hub.checkpoint` no tienen efecto en esta versión.

## Modo efímero

`rediacc.hub.mode=ephemeral` da un entorno limpio con cada contenedor nuevo, para demostraciones, formación o CI. El espacio de trabajo está respaldado en RAM, no hay una carpeta personal duradera y todos los archivos desaparecen con el contenedor. El valor predeterminado, `persistent`, conserva el espacio de trabajo y la carpeta personal.

## Relacionado

- [Hub](/es/docs/hub)
- [OAuth del Hub](/es/docs/hub-oauth)
- [Operaciones del Hub](/es/docs/hub-operations)
