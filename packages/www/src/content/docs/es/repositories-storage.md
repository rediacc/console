---
title: Almacenamiento y tamaño de los repositorios
description: "Cambia el tamaño de un repositorio, devuelve al pool el espacio liberado con trim y deja que la máquina haga crecer y recorte los repositorios automáticamente."
category: Guides
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: es
sourceHash: "b29fc2faf638eb21"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Almacenamiento y tamaño de los repositorios

El tamaño de un repositorio es un máximo, no una asignación: el repositorio usa espacio del datastore solo para los datos realmente escritos. Tres herramientas lo gestionan: redimensionar para el máximo, trim para devolver al pool los bloques liberados, y una política de tamaño que hace ambas cosas automáticamente.

## Redimensionar

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` funciona con el repositorio montado y no puede reducir. `repo resize` necesita que el repositorio esté antes desmontado (`rdc repo down my-app --unmount`).

## Recuperar espacio con trim

Eliminar archivos dentro de un repositorio libera espacio solo para ese repositorio. `repo trim` devuelve esos bloques al pool compartido del datastore, en línea y sin tiempo de inactividad.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Un repositorio con una copia de seguridad activa se omite y se notifica, porque la copia sigue referenciando sus bloques.
- Un segundo trim justo después del primero informa de 0 bytes. Es lo esperado.
- `--docker` nunca elimina imágenes con etiqueta. `--docker-volumes` elimina también los volúmenes sin usar, lo que borra datos, y solo está disponible desde la CLI. `--docker` se ejecuta incluso durante una copia de seguridad.

Para una limpieza más a fondo del almacenamiento de Docker de un repositorio, usa `rdc repo prune` (una simulación hasta que se indique `--apply`).

## Política de tamaño automática

Una política activa el crecimiento automático en línea y los trims programados. La máquina aplica las políticas cada pocos minutos.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Opción | Significado | Valor por defecto |
|---|---|---|
| `--auto-grow` | Crece en línea cuando el sistema de archivos cruza el umbral | desactivado |
| `--max-quota` | Tope del crecimiento automático. Obligatorio con `--auto-grow`: definirlo es consentir el sobreaprovisionamiento del pool | ninguno |
| `--grow-threshold` | Porcentaje de uso del sistema de archivos que provoca un crecimiento | 85 |
| `--grow-step` | Crecimiento por paso: absoluto (`10G`) o un porcentaje (`20%`) | 20% |
| `--grow-when-free-bytes` | Crece también cuando el espacio libre baja de este tamaño | desactivado |
| `--auto-trim` | Ejecuta trims programados | desactivado |
| `--trim-interval` | Horas mínimas entre trims | 24 |

Salvaguardas:

- El crecimiento automático se rechaza cuando el espacio libre del pool está por debajo de una reserva.
- El crecimiento automático espera entre dos crecimientos del mismo repositorio y nunca supera `--max-quota`.
- Nada se reduce automáticamente. Reducir el máximo sigue siendo un `repo resize` manual con el repositorio desmontado.
- Un ajuste por repositorio sustituye al valor predeterminado de la máquina, y un `policy set` repetido cambia solo las opciones que se pasan.

El mismo comando define los [límites de recursos](/es/docs/repositories-limits).

## Relacionado

- [Repositorios](/es/docs/repositories)
- [Limpieza](/es/docs/pruning)
- [Monitorización](/es/docs/monitoring)
