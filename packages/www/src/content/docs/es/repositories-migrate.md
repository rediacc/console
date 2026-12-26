---
title: Migrar un repositorio
description: "Mueve un repositorio a otra máquina con un breve tiempo de inactividad, y limpia los restos tras operaciones fallidas."
category: Guides
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: es
sourceHash: "43077971f9f377e3"
sourceCommit: "56c804ff06f0195b2f8e3d6748a08b1097e9fdf1"
---

# Migrar un repositorio

`rdc repo migrate` mueve un repositorio de una máquina a otra. La primera copia se hace mientras la aplicación funciona. Después la aplicación se detiene, siguen los cambios hechos desde entonces, y arranca en la máquina nueva. El tiempo de inactividad es el apagado de la aplicación, esa última copia y el arranque en la máquina nueva, normalmente de segundos a unos pocos minutos.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Cómo se ejecuta una migración

1. **Precopia.** Los datos se transfieren mientras el repositorio sigue funcionando en el origen.
2. **Corte.** El repositorio se detiene en el origen, una pasada final sincroniza los cambios restantes y el repositorio se inicia en el destino.
3. **Cambio.** El enrutamiento apunta a la máquina nueva y se actualiza el DNS, salvo que se indique `--skip-dns`.

Por defecto, las imágenes de origen se eliminan cuando el traslado termina bien. Pasa `--keep-source` para conservarlas.

![Migración en vivo de un repositorio](/img/repo-migrate-flow.svg)

## Opciones

| Opción | Descripción |
|---|---|
| `--to <place>` | Máquina o clúster de destino |
| `--provision <provider>` | Aprovisiona antes el destino mediante un proveedor de nube, por ejemplo `hetzner` o `linode` |
| `--checkpoint` | Por ahora no se acepta. La aplicación arranca de cero desde su disco en el destino |
| `--bwlimit <limit>` | Límite de transferencia, por ejemplo `12.5M`, `12Mi` o `100Mbps` |
| `--skip-dns` | Deja sin cambios los registros DNS |
| `--keep-source` | Conserva las imágenes de origen tras un traslado correcto |
| `--delta-base <guid>`, `--strategy <strategy>` | Control avanzado del delta del corte. Consulta la [transferencia con delta](/es/docs/repo-branching-delta) |

## Push o migrate

| | `repo push` | `repo migrate` |
|---|---|---|
| Operación | Copia | Traslado |
| Origen después | Sin cambios | Eliminado salvo con `--keep-source` |
| Tiempo de inactividad | Ninguno | Corte breve |
| Actualización del DNS | No | Sí, salvo con `--skip-dns` |
| Uso típico | Copia de seguridad, clon de staging | Sustitución de máquina |

## Limpiar los restos

Tras eliminar repositorios o recuperarse de operaciones fallidas, pueden quedar directorios de montaje y archivos de bloqueo huérfanos. Previsualiza y después elimínalos:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Solo se eliminan los recursos sin una imagen de repositorio correspondiente, y los directorios de montaje que no están vacíos nunca se eliminan. Consulta [Limpieza](/es/docs/pruning) para el conjunto completo de opciones.

## Relacionado

- [Repositorios](/es/docs/repositories)
- [Tutorial de migración en vivo](/es/docs/tutorial-live-migration)
- [Guía de migración](/es/docs/migration)
