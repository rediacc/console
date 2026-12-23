---
title: Limpieza
description: "Elimina los artefactos huérfanos del datastore, las imágenes de repositorios desconocidos y los restos de la configuración local para recuperar espacio en disco y mantener el estado coherente."
category: Guides
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: es
sourceHash: "7c796148c7e3e6a2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Limpieza

La limpieza elimina el estado que ya no corresponde a ningún recurso activo. Dos comandos cubren dos ámbitos, y cada uno funciona sin el otro. Ambos aplican los cambios por defecto, así que ejecuta antes `--dry-run`.

| Comando | Limpia |
|---|---|
| `rdc machine prune <machine>` | Artefactos del datastore en la máquina y, opcionalmente, las imágenes de repositorios huérfanos o desconocidos |
| `rdc config prune` | Restos en la configuración local: caché de certificados, archivos caducados, referencias colgantes |

Las instantáneas del almacén de fragmentos no se limpian aquí. El servidor las poda según una [política de retención](/es/docs/backup-restore-retention). Para recuperar espacio dentro de repositorios activos, usa [`rdc repo trim`](/es/docs/repositories-storage#reclaim-space-with-trim).

## Limpieza de la máquina

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

La ejecución básica limpia lo que dejan los repositorios eliminados: directorios de montaje vacíos, archivos de bloqueo obsoletos, instantáneas de ejecuciones de copia interrumpidas, sandboxes huérfanos de VS Code, cadenas de cortafuegos huérfanas y entradas huérfanas de `authorized_keys` de SSH de repositorios que ya no están activos. Algunas categorías dejan al descubierto otras, así que una segunda ejecución recoge la cascada. Un datastore limpio termina la simulación con `No orphaned resources found. Datastore is clean.`

### Eliminar imágenes de repositorios

Dos opciones explícitas eliminan también imágenes de repositorios. Ambas comprueban antes: un repositorio montado o en ejecución en la máquina se notifica y se omite, y `--force-delete-mounted` lo anula.

- `--orphaned-repos` es tosca. Elimina todas las imágenes que no estén en ningún archivo de configuración de `~/.config/rediacc/`, incluidos los forks hechos con otras herramientas.
- `--prune-unknown` es quirúrgica, y la opción para la limpieza rutinaria. Elimina solo las imágenes que no están en ninguna configuración y no llevan marca de fork en el espejo de estado de la máquina.

### Fase 3: `--prune-unknown` (quirúrgica)

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Los repositorios creados antes de que existiera el espejo de estado y no vueltos a montar desde entonces aparecen como `unknown` en `rdc repo list -m`, sean lo que sean. Revisa la simulación antes de eliminar.

## Limpieza de la configuración

`rdc config prune` trabaja solo sobre el archivo de configuración local, sin SSH. Limpia tres grupos:

1. **Entradas de la caché de certificados** cuyo repositorio, máquina o GUID ya no está en la configuración.
2. **Repositorios archivados caducados**, eliminados hace más de 90 días. Las entradas más recientes se conservan y se notifican con los días restantes, porque cada una contiene la clave de disco que abre las copias de seguridad de su repositorio.
3. **Referencias colgantes**: una máquina vinculada a una estrategia que ya no existe, y filtros de estrategia que nombran un repositorio que ya no existe.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Opción | Efecto |
|------|--------|
| `--purge-archived` | Elimina todos los repositorios archivados con su clave de disco, sin tener en cuenta la gracia. Las copias de seguridad de estos repositorios ya no se podrán abrir. Pregunta antes y rechaza a los agentes |
| `--orphan-repos` | Elimina las entradas de repositorios situadas en ninguna máquina. Sus credenciales se pierden para siempre, así que ejecuta antes `rdc config reconcile` |
| `--gone-machine-repos` | Archiva las entradas situadas en una máquina que ya no está en la configuración. Selecciona solo este grupo |

Los recursos activos, las credenciales, el bloque de cuenta y los hosts conocidos nunca se tocan.

## Migración: relleno del espejo de estado

El espejo en el que se apoya `--prune-unknown` se escribe al hacer un fork y en cada guardado del estado de un repositorio, así que un repositorio antiguo que nunca se ha vuelto a montar no lo tiene. Rellenarlo es una tarea del operador en la máquina: `sudo renet repository backfill-state-mirror --mark-as-fork <guid>,...`.

## Seguridad

- **Varias configuraciones.** `--orphaned-repos` lee todos los archivos de configuración, así que un repositorio en `production.json` sobrevive a una limpieza contra `staging.json`. Una configuración obsoleta pierde esa protección.
- **Entradas archivadas.** Un repositorio eliminado con `--archive-config` se puede restaurar con `rdc repo admin archive restore <guid>` durante 90 días, el mismo tiempo que se conservan sus copias de seguridad. Después, ambos comandos de limpieza eliminan la entrada.
- **Periodo de gracia de las imágenes.** `rdc machine prune --orphaned-repos` deja la imagen de un repositorio archivado en la máquina durante 7 días. `--grace-days` prevalece sobre `defaults.pruneGraceDays`, que prevalece sobre 7. Define el valor predeterminado con `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. No acorta los 90 días.

## Relacionado

- [Retención y almacenamiento](/es/docs/backup-restore-retention)
- [Repositorios](/es/docs/repositories)
- [Descarga de copias de seguridad](/es/docs/backup-download)
