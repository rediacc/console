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
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Limpieza

La limpieza elimina el estado que ya no corresponde a ningún recurso activo. Dos comandos cubren dos ámbitos, y cada uno funciona sin el otro. Ambos aplican los cambios por defecto, así que ejecuta antes `--dry-run`. Una simulación no escribe nada, ni en la máquina ni en la configuración.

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

- `--orphaned-repos` es tosca. Elimina todas las imágenes que ningún archivo de configuración de `~/.config/rediacc/` nombre, incluidos los forks hechos con otras herramientas.
- `--prune-unknown` es quirúrgica, y la opción para la limpieza rutinaria. Elimina solo las imágenes que no están en ninguno de esos archivos de configuración y no llevan marca de fork en el espejo de estado de la máquina.

Una imagen que una configuración nombra nunca se elimina, y tampoco la imagen de la que desciende un fork configurado. Para quitar una imagen padre así, elimina primero sus forks: la ejecución los nombra. La imagen de un repositorio eliminado solo se borra en la máquina donde se eliminó. En otra máquina se queda, digan lo que digan `--force` o `--grace-days`, y la ejecución nombra el comando que la elimina allí: `rdc repo admin orphan delete <guid>@<machine>`. Lo mismo ocurre cuando la entrada archivada no dice dónde se eliminó el repositorio. `--force` solo pone fin al periodo de gracia de las imágenes archivadas. No omite ninguna pregunta. De una configuración almacenada en el servidor de cuentas se leen tanto la copia del servidor como el archivo local, así que un cambio local aún no subido también cuenta. Si una configuración no se puede leer, la ejecución se rechaza, también con `--force`, y el comando termina con un código distinto de cero.

Justo antes de cada eliminación se vuelven a leer la máquina y todas las configuraciones. Una imagen que entretanto se haya montado, restaurado o registrado se omite, y la ejecución indica por qué. Cuando una configuración deja de poder leerse a mitad del proceso, la ejecución se detiene, informa de lo que eliminó y de lo que dejó, también en JSON, y termina con 1.

En la consola web, y a través de `rdc serve`, una ejecución lee una sola configuración. Lista las imágenes que esa misma configuración archivó y no elimina ninguna. Ejecuta el comando con `rdc` en un ordenador para eliminarlas.

### Eliminar imágenes desconocidas con `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Los repositorios creados antes de que existiera el espejo de estado y no vueltos a montar desde entonces aparecen como `unknown` en `rdc repo list -m`, sean lo que sean. Revisa la simulación antes de eliminar.

Al iniciar un fork con `rdc repo up` queda registrado que es un fork, y `--prune-unknown` nunca elimina un fork registrado. Solo se puede iniciar así un repositorio que una configuración nombre. Un repositorio original solo está protegido por una configuración que este equipo pueda leer. Cuando una imagen de la lista pertenezca a una configuración de otro equipo, no ejecutes aquí el comando sin `--dry-run`: la ejecución puede eliminar esa imagen.

La ejecución enumera el GUID, el tamaño y la antigüedad de cada imagen y las configuraciones que ha leído. Las configuraciones de otros ordenadores no están entre ellas, así que en la lista puede haber una imagen que alguna de ellas use.

### Quitar lo que han conservado los push

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Un push a otra máquina conserva una copia de la imagen en las dos máquinas, para que el siguiente push envíe solo la diferencia. `--push-bases` lista estas copias y no quita nada más. Solo se quita una copia que lo es con certeza: la máquina o una configuración tiene un registro del push. Una copia que alguien haya abierto como aplicación se queda, igual que todo aquello de lo que la ejecución no esté segura. Primero lista el espacio y pregunta. El siguiente push de estas aplicaciones envía la imagen completa una vez. Una IA y una ejecución en la consola web solo reciben la lista. Un repositorio eliminado se lleva sus copias de ambas máquinas y dice cuáles ha conservado una máquina. `--push-bases` las elimina más tarde.

## Limpieza de la configuración

`rdc config prune` trabaja solo sobre el archivo de configuración local, sin SSH. Limpia tres grupos:

1. **Entradas de la caché de certificados** cuyo repositorio, máquina o GUID ya no está en la configuración.
2. **Repositorios archivados caducados**, eliminados hace más de 90 días, cuando otra entrada de la configuración tiene la misma clave de disco. Una entrada que contiene la única copia de una clave de disco se conserva, por antigua que sea, y el comando la nombra. Las entradas más recientes se notifican con los días restantes.
3. **Referencias colgantes**: una máquina vinculada a una estrategia que ya no existe, y filtros de estrategia que nombran un repositorio que ya no existe. Un repositorio de la lista `--include` de una estrategia de copia de seguridad solo se quita cuando se ha eliminado, o después de una pregunta, porque una aplicación a la que se cambió el nombre perdería su copia de seguridad. Cuando se sabe con certeza su nombre nuevo, la lista lo adopta. El último nombre de una lista siempre se queda, ya que una lista vacía significa todos los originales.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Opción | Efecto |
|------|--------|
| `--purge-archived` | Elimina todos los repositorios archivados con su clave de disco, sin tener en cuenta la antigüedad. Las copias de seguridad de estos repositorios ya no se podrán abrir. El comando muestra cada uno, marca las únicas copias de una clave y pide a una persona que escriba el número de registros. Se rechaza a los agentes |
| `--orphan-repos` | Mueve al archivo las entradas de repositorios que no están en ninguna máquina. Cada una conserva su clave de disco y los secretos del repositorio. Una IA solo hace esto con la aprobación de una persona. Ejecuta antes `rdc config reconcile` |
| `--gone-machine-repos` | Archiva las entradas situadas en una máquina que ya no está en la configuración. Selecciona solo este grupo |

Los recursos activos, las credenciales, el bloque de cuenta y los hosts conocidos nunca se tocan.

## Seguridad

- **Varias configuraciones.** Las dos opciones leen todos los archivos de configuración del ordenador, así que un repositorio en `production.json` sobrevive a una limpieza contra `staging.json`. Una configuración obsoleta pierde esa protección.
- **Entradas archivadas.** Un repositorio eliminado con `--archive-config` se puede restaurar con `rdc repo admin archive restore <guid>`. Pasados 90 días, ambos comandos de limpieza eliminan la entrada, salvo que contenga la única copia de su clave de disco. Una entrada así solo desaparece cuando una persona la elimina definitivamente con `rdc repo admin archive purge <guid>`.
- **Periodo de gracia de las imágenes.** Las dos opciones dejan la imagen de un repositorio archivado en la máquina donde se eliminó durante 7 días, salvo que se indique `--force`. `--grace-days` prevalece sobre `defaults.pruneGraceDays`, que prevalece sobre 7. Define el valor predeterminado con `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. No acorta los 90 días. Cuando los relojes del ordenador y de la máquina difieren, cuenta el más atrasado.
- **Máquinas y datastores completos.** `rdc machine deprovision` y `rdc datastore delete` se rechazan mientras la configuración actual no nombre alguna imagen que hay dentro, mientras todavía se conserve allí una aplicación eliminada, o cuando no se pueden listar las imágenes. `--force` no cambia eso. Una máquina que ya no existe o que ya no responde se quita de la configuración con `rdc machine remove`, que no destruye nada.

## Relacionado

- [Retención y almacenamiento](/es/docs/backup-restore-retention)
- [Repositorios](/es/docs/repositories)
- [Descarga de copias de seguridad](/es/docs/backup-download)
